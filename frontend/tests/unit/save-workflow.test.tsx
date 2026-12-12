import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { SaveWorkflow } from "../../src/components/features/workflows/save-workflow";
import { listedWorkflows } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const DRAFT_ID = "01937a5e-7f00-7000-8000-000000000501";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("save as workflow ($dir)", ({ dir, locale, messages }) => {
  const labels = messages.saveWorkflow;
  let client: QueryClient;
  function show() {
    client = new QueryClient();
    const tree = (draftId: string) => (
      <StrictMode>
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={client}>
              <SaveWorkflow wsId="ws-1" draftId={draftId} />
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>
      </StrictMode>
    );
    const { rerender } = render(tree(DRAFT_ID));
    return { changeDraft: (draftId: string) => rerender(tree(draftId)) };
  }
  /** The key of every save sent; the default handler still answers it. */
  function recordKeys() {
    const keys: string[] = [];
    server.use(
      http.post("/api/v1/workspaces/ws-1/workflows", ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key") ?? "");
      }),
    );
    return keys;
  }
  /** Fails the next save only, recording its key (a later handler answers first). */
  const failOnce = (keys: string[], response: () => Response) =>
    server.use(
      http.post(
        "/api/v1/workspaces/ws-1/workflows",
        ({ request }) => {
          keys.push(request.headers.get("Idempotency-Key") ?? "");
          return response();
        },
        { once: true },
      ),
    );
  /** Presses Save and waits until that request is answered and on screen. */
  async function press(dialog: HTMLElement, keys: string[]) {
    const sent = keys.length;
    fireEvent.click(within(dialog).getByRole("button", { name: labels.save }));
    await waitFor(() => {
      expect(keys).toHaveLength(sent + 1);
      expect(client.isMutating()).toBe(0);
    });
    // TanStack Query tells React about the result on the next timer tick.
    await act(() => new Promise((resolve) => setTimeout(resolve)));
  }
  async function open() {
    const button = screen.getByRole("button", { name: labels.action });
    button.focus();
    fireEvent.click(button);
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
    const opener = screen.getByRole("button", { name: labels.action });
    const { field, save } = await open();
    expect(document.activeElement).toBe(field);
    expect(field.maxLength).toBe(100);
    expect(field.required).toBe(true);
    expect(save.disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("sends the trimmed name and draft id once, then links to the new workflow", async () => {
    const created = vi.fn();
    const keys: (string | null)[] = [];
    server.use(
      http.post("/api/v1/workspaces/ws-1/workflows", async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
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
    expect(keys).toEqual([expect.stringMatching(UUID)]);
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

  it("keeps the key while the same save is retried", async () => {
    const keys = recordKeys();
    show();
    const { dialog, field } = await open();
    fireEvent.change(field, { target: { value: "Month end" } });
    failOnce(keys, () => HttpResponse.error());
    await press(dialog, keys);
    failOnce(keys, () => new HttpResponse(null, { status: 500 }));
    await press(dialog, keys);
    await press(dialog, keys);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(UUID);
    expect(new Set(keys).size).toBe(1);
  });

  it("takes a new key when the name or the draft changes", async () => {
    const keys = recordKeys();
    setScenario("workflows_create", "RATE_LIMITED");
    const { changeDraft } = show();
    const { dialog, field } = await open();
    fireEvent.change(field, { target: { value: "first" } });
    await press(dialog, keys);
    fireEvent.change(field, { target: { value: "second" } });
    await press(dialog, keys);
    changeDraft("01937a5e-7f00-7000-8000-000000000502");
    await press(dialog, keys);
    expect(new Set(keys).size).toBe(3);
  });

  it("takes a new key in a new dialog, after a failure or a success", async () => {
    const keys = recordKeys();
    show();
    for (const failed of [true, false, false]) {
      const { dialog, field } = await open();
      fireEvent.change(field, { target: { value: "Month end" } });
      if (failed) setScenario("workflows_create", "RATE_LIMITED");
      else setScenario("workflows_create", "ok");
      await press(dialog, keys);
      fireEvent.keyDown(document, { key: "Escape" });
    }
    expect(new Set(keys).size).toBe(3);
  });

  it("explains a key mismatch and saves with a new key on the next press", async () => {
    const keys = recordKeys();
    show();
    const { dialog, field } = await open();
    fireEvent.change(field, { target: { value: "Month end" } });
    failOnce(keys, () =>
      HttpResponse.json(
        {
          type: "about:blank",
          title: "x",
          status: 409,
          code: "IDEMPOTENCY_KEY_MISMATCH",
          correlation_id: "corr-1",
        },
        {
          status: 409,
          headers: { "Content-Type": "application/problem+json" },
        },
      ),
    );
    await press(dialog, keys);
    expect(within(dialog).getByRole("alert").textContent).toBe(
      labels.keyMismatch,
    );
    await press(dialog, keys);
    await within(dialog).findByRole("link", { name: labels.openWorkflow });
    expect(keys).toHaveLength(2);
    expect(keys[1]).toMatch(UUID);
    expect(keys[1]).not.toBe(keys[0]);
  });
});
