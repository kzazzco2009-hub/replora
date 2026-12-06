import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunAgain } from "../../src/components/features/workflows/run-again";
import { listedFiles } from "../msw/handlers/files";
import { workflowDetail } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

let restore: () => void;
beforeEach(() => {
  restore = installSelectJsdomPolyfills();
  document.cookie = "replora_csrf=test-token";
});
afterEach(() => restore());

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("run again ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.runAgain;
  function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <RunAgain wsId="ws-1" workflow={workflowDetail} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  async function open() {
    fireEvent.click(screen.getByRole("button", { name: labels.action }));
    return screen.findByRole("dialog", { name: labels.title });
  }
  /** Picks the listed files for the two inputs (orders, payments); the first page has one ready file. */
  async function chooseBoth(dialog: HTMLElement) {
    const [orders, payments] = await Promise.all(
      ["orders", "payments"].map((name) =>
        within(dialog).findByLabelText(name),
      ),
    );
    fireEvent.click(orders);
    fireEvent.click(
      await screen.findByRole("option", { name: listedFiles[0].display_name }),
    );
    fireEvent.click(
      await within(dialog).findByRole("button", { name: labels.loadMore }),
    );
    fireEvent.click(payments);
    fireEvent.click(
      await screen.findByRole("option", { name: listedFiles[2].display_name }),
    );
  }

  it("lists one picker per input, keeps check disabled until all are chosen, and shows loading", async () => {
    show();
    const dialog = await open();
    expect(within(dialog).getByRole("status").textContent).toBe(labels.loading);
    const check = await within(dialog).findByRole<HTMLButtonElement>("button", {
      name: labels.check,
    });
    expect(check.disabled).toBe(true);
    await chooseBoth(dialog);
    await waitFor(() => expect(check.disabled).toBe(false));
  });

  it("picks the files without a React console warning (controlled Select)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    show();
    await chooseBoth(await open());
    const logged = [...error.mock.calls, ...warn.mock.calls];
    error.mockRestore();
    warn.mockRestore();
    expect(logged).toEqual([]);
  });

  it("checks the chosen files and shows a compatible result without starting anything", async () => {
    const created = vi.fn();
    server.use(
      http.post("/api/v1/workspaces/ws-1/runs", () => {
        created();
        return HttpResponse.json({});
      }),
    );
    show();
    const dialog = await open();
    await chooseBoth(dialog);
    fireEvent.click(
      await within(dialog).findByRole("button", { name: labels.check }),
    );
    expect(await within(dialog).findByText(labels.compatible)).toBeTruthy();
    expect(created).not.toHaveBeenCalled();
  });

  it("shows drift per input with the suggestion and starts no run", async () => {
    setScenario("workflows_replay_check", "DRIFT");
    const created = vi.fn();
    server.use(
      http.post("/api/v1/workspaces/ws-1/runs", () => {
        created();
        return HttpResponse.json({});
      }),
    );
    show();
    const dialog = await open();
    await chooseBoth(dialog);
    fireEvent.click(
      await within(dialog).findByRole("button", { name: labels.check }),
    );
    expect(await within(dialog).findByText(labels.drift)).toBeTruthy();
    const found = within(dialog).getAllByText(
      (_, element) =>
        element?.tagName === "BDI" && element.textContent === "Amount ",
    );
    expect(found).toHaveLength(2);
    expect(within(dialog).getAllByText("amount").length).toBeGreaterThan(0);
    expect(created).not.toHaveBeenCalled();
  });

  it("explains a wrong file count and maps other problems by code", async () => {
    setScenario("workflows_replay_check", "WRONG_COUNT");
    show();
    const dialog = await open();
    await chooseBoth(dialog);
    fireEvent.click(
      await within(dialog).findByRole("button", { name: labels.check }),
    );
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      locale === "en" ? "Choose exactly 2 files." : "اختر ملفين بالضبط.",
    );
    setScenario("workflows_replay_check", "NOT_FOUND");
    fireEvent.click(within(dialog).getByRole("button", { name: labels.check }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toBe(
        messages.errors.problem.NOT_FOUND,
      ),
    );
    expect(within(dialog).queryByText("internal detail")).toBeNull();
  });

  it("closes with Escape", async () => {
    show();
    await open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
