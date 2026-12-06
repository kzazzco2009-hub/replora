import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { SaveWorkflow } from "../../src/components/features/workflows/save-workflow";
import { listedWorkflows } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const DRAFT_ID = "01937a5e-7f00-7000-8000-000000000501";
beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("save as workflow ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.saveWorkflow;
  function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <SaveWorkflow wsId="ws-1" draftId={DRAFT_ID} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  async function open() {
    fireEvent.click(screen.getByRole("button", { name: labels.action }));
    const dialog = await screen.findByRole("dialog", { name: labels.title });
    return {
      dialog,
      field: within(dialog).getByRole<HTMLInputElement>("textbox", {
        name: labels.name,
      }),
      save: within(dialog).getByRole<HTMLButtonElement>("button", {
        name: labels.save,
      }),
    };
  }

  it("opens a labelled dialog with the name field focused and Escape closing it", async () => {
    show();
    const { field, save } = await open();
    expect(document.activeElement).toBe(field);
    expect(field.maxLength).toBe(100);
    expect(field.required).toBe(true);
    expect(save.disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends the trimmed name and draft id once, then links to the new workflow", async () => {
    const created = vi.fn();
    server.use(
      http.post("/api/v1/workspaces/ws-1/workflows", async ({ request }) => {
        created(await request.json());
        return HttpResponse.json(
          { ...listedWorkflows[0], name: "Month end" },
          { status: 201 },
        );
      }),
    );
    show();
    const { dialog, field, save } = await open();
    fireEvent.change(field, { target: { value: "  Month end  " } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    fireEvent.click(save);
    const link = await within(dialog).findByRole("link", {
      name: labels.openWorkflow,
    });
    expect(link.getAttribute("href")).toBe(
      `/${locale}/workflows/${listedWorkflows[0].id}`,
    );
    expect(within(dialog).getByText("Month end").tagName).toBe("BDI");
    expect(created).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledWith({
      name: "Month end",
      draft_id: DRAFT_ID,
    });
  });

  it("shows a pending state while saving", async () => {
    server.use(
      http.post("/api/v1/workspaces/ws-1/workflows", async () => {
        await delay(50);
        return HttpResponse.json(listedWorkflows[0], { status: 201 });
      }),
    );
    show();
    const { dialog, field, save } = await open();
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.click(save);
    const busy = await within(dialog).findByRole("button", {
      name: labels.saving,
    });
    expect(busy.hasAttribute("disabled")).toBe(true);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    await within(dialog).findByRole("link", { name: labels.openWorkflow });
  });

  it("shows a 422 on the name field and a problem by code, never its detail", async () => {
    setScenario("workflows_create", "BAD_NAME");
    show();
    const { dialog, field, save } = await open();
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.click(save);
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      messages.errors.problem.VALIDATION_FAILED,
    );
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(within(dialog).queryByText("internal detail")).toBeNull();
    expect(save.disabled).toBe(false);
  });

  it.each(["DRAFT_INVALID", "RATE_LIMITED", "PERMISSION_DENIED"] as const)(
    "maps %s to its message",
    async (code) => {
      setScenario("workflows_create", code);
      show();
      const { dialog, field, save } = await open();
      fireEvent.change(field, { target: { value: "x" } });
      fireEvent.click(save);
      expect((await within(dialog).findByRole("alert")).textContent).toBe(
        messages.errors.problem[code],
      );
    },
  );
});
