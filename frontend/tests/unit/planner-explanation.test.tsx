import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DescribeStep } from "../../src/components/features/describe/describe-step";
import { PlannerExplanation } from "../../src/components/features/describe/planner-explanation";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";

vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const baseDraft: Draft = {
  id: "d1",
  prompt: "x",
  planner: "ai",
  definition: {
    schema_version: 1,
    nodes: [],
    edges: [],
    inputs: [],
    outputs: [],
    resource_policy: {
      max_files: 10,
      max_file_size: 1,
      node_timeout_seconds: 1,
      run_timeout_seconds: 1,
    },
    review_policy: { on_warning: "review" },
  },
  plan_hash: "0".repeat(64),
  explanation: { text: "Matches orders to payments by order number." },
  ai_disclosure: { sent_fields: [], samples_sent: false },
  validation: { valid: true, errors: [], warnings: [] },
  created_at: "2026-12-04T10:00:00Z",
};
const aiDraft: Draft = {
  ...baseDraft,
  ai_disclosure: {
    sent_fields: ["request", "file_names", "columns", "mystery_field"],
    samples_sent: false,
  },
};
const fallback: Draft = {
  ...baseDraft,
  planner: "template",
  explanation: { key: "templates.reconcile.title", params: {} },
  validation: {
    valid: true,
    errors: [],
    warnings: [{ code: "AI_FALLBACK", path: "", params: {} }],
  },
};

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("planner explanation ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.ai;

  function show(draft: Draft) {
    return render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <PlannerExplanation draft={draft} />
        </NextIntlClientProvider>
      </div>,
    );
  }

  it("labels an AI explanation with a badge and a check-it warning", () => {
    show(aiDraft);
    expect(screen.getByText(baseDraft.explanation.text!)).toBeTruthy();
    expect(screen.getByText(t.writtenByAi)).toBeTruthy();
    const badge = screen.getByText(t.badge);
    expect(badge.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("lists what was sent with labels, hiding unknown field names", () => {
    show(aiDraft);
    for (const label of [
      t.fields.request,
      t.fields.file_names,
      t.fields.columns,
      t.fields.other,
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.queryByText(t.fields.sample_rows)).toBeNull();
    expect(screen.queryByText(/mystery_field/)).toBeNull();
    expect(screen.getByText(t.samplesNotSent)).toBeTruthy();
  });

  it("says when sample rows were sent", () => {
    const sent = {
      sent_fields: ["request", "sample_rows"],
      samples_sent: true,
    };
    show({ ...aiDraft, ai_disclosure: sent });
    expect(screen.getByText(t.fields.sample_rows)).toBeTruthy();
    expect(screen.getByText(t.samplesSent)).toBeTruthy();
    expect(screen.queryByText(t.samplesNotSent)).toBeNull();
  });

  it("translates a template explanation and shows the AI_FALLBACK notice", () => {
    show(fallback);
    expect(screen.getByText(messages.templates.reconcile.title)).toBeTruthy();
    const notice = screen.getByRole("status");
    expect(notice.textContent).toBe(t.fallback);
    expect(notice.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText(t.badge)).toBeNull();
    expect(screen.queryByText(t.sentHeading)).toBeNull();
  });

  it.each([
    [["request", "file_names", "file_types", "columns", "row_counts"], false],
    [["request", "file_names", "sample_rows"], true],
  ])(
    "shows the notice and what the failed AI call received (%j, samples %s)",
    (sent_fields, samples_sent) => {
      show({ ...fallback, ai_disclosure: { sent_fields, samples_sent } });
      expect(screen.getByRole("status").textContent).toBe(t.fallback);
      expect(screen.getByText(t.sentHeading)).toBeTruthy();
      for (const field of sent_fields) {
        const label = t.fields[field as keyof typeof t.fields];
        expect(screen.getByText(label)).toBeTruthy();
      }
      expect(screen.queryByText(t.fields.sample_rows) !== null).toBe(
        samples_sent,
      );
      expect(
        screen.getByText(samples_sent ? t.samplesSent : t.samplesNotSent),
      ).toBeTruthy();
      expect(screen.getByText(messages.templates.reconcile.title)).toBeTruthy();
      expect(screen.queryByText(t.badge)).toBeNull();
      expect(screen.queryByText(t.writtenByAi)).toBeNull();
    },
  );

  it("shows the panel after the describe step creates an AI draft", async () => {
    server.use(
      http.post("/api/v1/workspaces/ws-1/drafts", () =>
        HttpResponse.json(aiDraft, { status: 201 }),
      ),
    );
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <DescribeStep
              wsId="ws-1"
              files={[{ id: "f1", displayName: "a.csv" }]}
              onBack={vi.fn()}
            />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: t.useAi }));
    fireEvent.change(screen.getByLabelText(t.promptLabel), {
      target: { value: "match" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: messages.describe.createDraft }),
    );
    expect(await screen.findByText(t.writtenByAi)).toBeTruthy();
    expect(screen.getByText(t.sentHeading)).toBeTruthy();
  });
});
