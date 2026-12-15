import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftIssues } from "../../src/components/features/describe/draft-issues";
import { PlannerExplanation } from "../../src/components/features/describe/planner-explanation";
import type { Draft } from "../../src/lib/api/drafts";

const draft: Draft = {
  id: "d1",
  prompt: "",
  planner: "template",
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
  explanation: { key: "templates.reconcile.title", params: {} },
  ai_disclosure: { sent_fields: [], samples_sent: false },
  validation: { valid: true, errors: [], warnings: [] },
  created_at: "2026-12-10T10:00:00Z",
};

/** One step, for the tests that name it (rendered without the explanation). */
const withStep: Draft["definition"] = {
  ...draft.definition,
  nodes: [
    { id: "compare", operation: { id: "compare", version: 1 }, params: {} },
  ],
};

const issue = (code: string, node_id?: string) => ({
  code,
  node_id,
  path: "nodes/0/params/key",
  params: {},
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("draft issues ($dir)", ({ dir, locale, messages }) => {
  const { issues } = messages.describe;
  const { workflow, planner } = messages.errors;

  function show(
    validation: Draft["validation"],
    definition?: Draft["definition"],
  ) {
    render(
      <div dir={dir}>
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          onError={(error) => {
            throw error;
          }}
        >
          {definition ? (
            <DraftIssues draft={{ ...draft, definition, validation }} />
          ) : (
            <PlannerExplanation draft={{ ...draft, validation }} />
          )}
        </NextIntlClientProvider>
      </div>,
    );
  }

  const section = (name: string) =>
    within(screen.getByRole("region", { name }));

  it("lists errors and warnings apart, naming the step", () => {
    show(
      {
        valid: false,
        errors: [issue("PARAM_INVALID", "compare")],
        warnings: [issue("KEY_AMBIGUOUS"), issue("VALUE_NOT_FOUND")],
      },
      withStep,
    );
    const step = messages.operations.compare.title;
    expect(section(issues.errors).getByRole("listitem").textContent).toBe(
      `${step}: ${workflow.PARAM_INVALID}`,
    );
    const warnings = section(issues.warnings)
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(warnings).toEqual([planner.KEY_AMBIGUOUS, planner.VALUE_NOT_FOUND]);
  });

  it("says something for a code it does not know, never the raw code", () => {
    show({ valid: false, errors: [issue("BRAND_NEW")], warnings: [] });
    expect(screen.getByText(messages.runReview.genericIssue)).toBeTruthy();
    expect(screen.queryByText(/BRAND_NEW/)).toBeNull();
  });

  it("adds nothing for a clean draft", () => {
    show(draft.validation);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("leaves AI_FALLBACK to its own notice", () => {
    show({ valid: true, errors: [], warnings: [issue("AI_FALLBACK")] });
    expect(screen.getByRole("status").textContent).toBe(
      messages.describe.ai.fallback,
    );
    expect(screen.queryByRole("region")).toBeNull();
  });
});
