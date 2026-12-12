import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import { server } from "../msw/server";

vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const FILES = [
  { id: "file-orders", displayName: "orders.csv" },
  { id: "file-payments", displayName: "payments.csv" },
];
beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

function problem(status: number, code: string, headers?: HeadersInit) {
  return HttpResponse.json(
    { type: "about:blank", title: code, status, code, detail: "SECRET-DETAIL" },
    { status, headers },
  );
}

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("AI prompt ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.ai;

  function show() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <DescribeStep wsId="ws-1" files={FILES} onBack={vi.fn()} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  const choose = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const prompt = () =>
    screen.getByLabelText<HTMLTextAreaElement>(t.promptLabel);
  const consent = () => screen.getByLabelText<HTMLInputElement>(t.consent);
  const submit = () =>
    screen.getByRole<HTMLButtonElement>("button", {
      name: messages.describe.createDraft,
    });

  function capture(response = problem(503, "PLANNER_UNAVAILABLE")) {
    const bodies: unknown[] = [];
    server.use(
      http.post("/api/v1/workspaces/ws-1/drafts", async ({ request }) => {
        bodies.push(await request.json());
        return response;
      }),
    );
    return bodies;
  }

  it("offers a clear choice, hides the prompt until chosen, and keeps consent off", () => {
    show();
    expect(screen.queryByLabelText(t.promptLabel)).toBeNull();
    choose(t.useAi);
    expect(prompt().maxLength).toBe(4000);
    expect(consent().checked).toBe(false);
    expect(screen.getByText(t.disclosureDefault)).toBeTruthy();
    expect(screen.getByText(t.samplesOff)).toBeTruthy();
    expect(screen.getByText("orders.csv, payments.csv").tagName).toBe("BDI");
  });

  it("fills the box from an example and needs a non-blank prompt", () => {
    show();
    choose(t.useAi);
    fireEvent.change(prompt(), { target: { value: "   " } });
    expect(submit().disabled).toBe(true);
    for (const text of Object.values(t.examples)) {
      fireEvent.click(screen.getByRole("button", { name: text }));
      expect(prompt().value).toBe(text);
    }
    expect(submit().disabled).toBe(false);
  });

  it("sends planner ai with every file and no samples, then share_samples only after consent", async () => {
    const bodies = capture();
    show();
    choose(t.useAi);
    fireEvent.change(prompt(), { target: { value: "  match them  " } });
    fireEvent.click(submit());
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      file_ids: ["file-orders", "file-payments"],
      prompt: "match them",
      planner: "ai",
      share_samples: false,
    });
    fireEvent.click(consent());
    expect(screen.getByText(t.samplesOn)).toBeTruthy();
    choose(t.useTemplate);
    choose(t.useAi);
    expect(consent().checked).toBe(false);
    fireEvent.click(consent());
    fireEvent.click(submit());
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ planner: "ai", share_samples: true });
  });

  it.each([
    ["PLANNER_BUDGET_EXCEEDED", 429, t.budgetExceededWait.split("{wait}")[0]],
    ["PLANNER_UNAVAILABLE", 503, t.unavailable],
    ["RATE_LIMITED", 429, messages.errors.problem.RATE_LIMITED],
  ])(
    "maps %s to its message and never shows the detail",
    async (code, status, text) => {
      capture(problem(status, code, { "Retry-After": "5400" }));
      show();
      choose(t.useAi);
      fireEvent.change(prompt(), { target: { value: "match" } });
      fireEvent.click(submit());
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(text);
      expect(alert.textContent).not.toContain("SECRET-DETAIL");
      expect(alert.textContent).not.toMatch(/[٠-٩]/);
    },
  );
});
