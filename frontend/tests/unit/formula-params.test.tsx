import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftParams } from "../../src/components/features/describe/draft-params";
import { unknownColumn } from "../../src/components/features/describe/formula-columns";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";

const text = { type: "string" };
const operation = {
  id: "compute_column",
  version: 1,
  title_key: "operations.compute_column.title",
  inputs: [],
  outputs: [],
  params_schema: {
    properties: { into: text, formula: { ...text, format: "formula" } },
    required: ["into", "formula"],
  },
};

const url = "/api/v1/workspaces/ws-1/drafts/d1";
let formula: string;
let errors: Draft["validation"]["errors"];
let sent: Draft["definition"] | undefined;

function draft(): Draft {
  return {
    id: "d1",
    prompt: "",
    planner: "template",
    definition: {
      schema_version: 1,
      nodes: [
        {
          id: "step",
          operation: { id: "compute_column", version: 1 },
          params: { into: "total", ...(formula ? { formula } : {}) },
        },
      ],
      edges: [],
      inputs: [
        {
          name: "file",
          label: "orders.csv",
          artifact_type: "RawFile",
          columns: ["order_id", "amount"],
          targets: [{ node_id: "step", port: "table" }],
        },
      ],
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
    explanation: { key: "plans.calculate", params: { file: "orders.csv" } },
    ai_disclosure: { sent_fields: [], samples_sent: false },
    validation: { valid: false, errors, warnings: [] },
    created_at: "2026-12-25T10:00:00Z",
  };
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  sent = undefined;
  errors = [];
  server.use(
    http.get("/api/v1/auth/me", () =>
      HttpResponse.json({ id: "u1", memberships: [{ id: "ws-1" }] }),
    ),
    http.get("/api/v1/operations", () => HttpResponse.json([operation])),
    http.get(url, () =>
      HttpResponse.json(draft(), { headers: { ETag: '"v1"' } }),
    ),
    http.patch(url, async ({ request }) => {
      sent = ((await request.json()) as Draft).definition;
      return HttpResponse.json(
        { ...draft(), definition: sent },
        { headers: { ETag: '"v2"' } },
      );
    }),
  );
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("formula setting ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.params;

  async function show(saved = "") {
    formula = saved;
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <DraftParams draftId="d1" onSaved={() => {}} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return screen.findByRole("textbox", { name: t.fields.formula });
  }
  const save = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: t.save });

  it("is written left to right, with examples, and saved as typed", async () => {
    const field = await show();
    expect(field.getAttribute("dir")).toBe("ltr");
    const examples = [...document.querySelectorAll("code")];
    expect(examples.map((code) => code.textContent)).toEqual(
      Object.values(t.formulaExamples),
    );
    expect(examples.every((code) => code.dir === "ltr")).toBe(true);
    fireEvent.change(field, { target: { value: "[amount] * 1.14" } });
    fireEvent.click(save());
    await waitFor(() =>
      expect(sent?.nodes[0].params).toEqual({
        into: "total",
        formula: "[amount] * 1.14",
      }),
    );
  });

  it("names a column the file doesn't have, and doesn't save it", async () => {
    const field = await show();
    fireEvent.change(field, { target: { value: "[amonut] * 2" } });
    expect(
      screen.getByText(t.formulaColumn.replace("{column}", "amonut")),
    ).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it("says when the server can't read it", async () => {
    errors = [
      {
        code: "PARAM_INVALID",
        path: "nodes/0/params/formula",
        node_id: "step",
        params: { field: "formula", rule: "format" },
      },
    ];
    await show("[amount] *");
    expect(screen.getByText(t.formulaInvalid)).toBeTruthy();
  });
});

describe("the columns a formula names", () => {
  it.each([
    ["[a] + [b]", "b"],
    ['if([a] = "[b]", 1, 2)', undefined],
    ["[a]]b] * 2", "a]b"],
  ])("%s", (source, missing) => {
    expect(unknownColumn(source, ["a"])).toBe(missing);
  });
});
