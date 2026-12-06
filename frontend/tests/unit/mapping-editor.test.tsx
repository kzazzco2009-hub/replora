import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { MappingEditor } from "../../src/components/features/workflows/mapping-editor";
import type { InputDrift } from "../../src/lib/api/workflows";
import { WORKFLOW_ID, drift } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const versions = `/api/v1/workspaces/ws-1/workflows/${WORKFLOW_ID}/versions`;
const two: InputDrift[] = [
  {
    input: "orders",
    expected_columns: ["a", "b", "k"],
    found_columns: ["k", "x", "y"],
    suggestions: [{ expected: "a", found: "x" }],
  },
];
let restore: () => void;
beforeEach(() => {
  restore = installSelectJsdomPolyfills();
  document.cookie = "replora_csrf=test-token";
});
afterEach(() => restore());

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("mapping editor ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.mapping;
  const onSaved = vi.fn();
  const onStale = vi.fn();
  function show(items: InputDrift[] = drift.drift) {
    onSaved.mockClear();
    onStale.mockClear();
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <MappingEditor
              wsId="ws-1"
              workflowId={WORKFLOW_ID}
              baseVersion={3}
              drift={items}
              onSaved={onSaved}
              onStale={onStale}
            />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  const save = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: labels.save });

  it("pre-fills the suggestion, marks it in text and saves version n+1 from the base version", async () => {
    const created = vi.fn();
    server.use(
      http.post(versions, async ({ request }) => {
        created(await request.json());
        return HttpResponse.json({ version: 4 }, { status: 201 });
      }),
    );
    show();
    expect(screen.getByText(labels.suggested)).toBeTruthy();
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(4));
    expect(created).toHaveBeenCalledWith({
      base_version: 3,
      mapping: { orders: { amount: "Amount " } },
    });
  });

  it("offers each found column once, opens from the keyboard and needs every row chosen", () => {
    show(two);
    expect(save().disabled).toBe(true);
    const trigger = screen.getByRole("combobox", { name: "orders: b" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(
      screen.getByRole("option", { name: "x" }).getAttribute("aria-disabled"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "y" }));
    expect(save().disabled).toBe(false);
  });

  it("picks a column without a React console warning (controlled Select)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    show(two);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "orders: b" }), {
      key: "Enter",
    });
    fireEvent.click(screen.getByRole("option", { name: "y" }));
    const logged = [...error.mock.calls, ...warn.mock.calls];
    error.mockRestore();
    warn.mockRestore();
    expect(logged).toEqual([]);
  });

  it("sends one request on a double click and shows a pending state", async () => {
    const created = vi.fn();
    server.use(
      http.post(versions, async () => {
        created();
        await delay(30);
        return HttpResponse.json({ version: 4 }, { status: 201 });
      }),
    );
    show();
    const button = save();
    fireEvent.click(button);
    fireEvent.click(button);
    const busy = await screen.findByRole("button", { name: labels.saving });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(created).toHaveBeenCalledTimes(1);
  });

  it("shows a 422 on the row that caused it, by code", async () => {
    setScenario("workflows_create_version", "BAD_MAPPING");
    show();
    fireEvent.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe(
      messages.errors.problem.VALIDATION_FAILED,
    );
    expect(
      screen
        .getByRole("combobox", { name: "orders: amount" })
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("says a newer version exists and offers a reload instead of saving", async () => {
    setScenario("workflows_create_version", "BASE_VERSION_STALE");
    show();
    fireEvent.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe(
      messages.errors.problem.BASE_VERSION_STALE,
    );
    expect(screen.queryByRole("button", { name: labels.save })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: labels.reload }));
    expect(onStale).toHaveBeenCalledTimes(1);
  });
});
