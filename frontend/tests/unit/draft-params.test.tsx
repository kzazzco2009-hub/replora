import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import {
  applyEdits,
  paramKind,
  type ParamField,
} from "../../src/components/features/describe/param-values";
import { PlannerExplanation } from "../../src/components/features/describe/planner-explanation";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";

const missingKey = {
  code: "PARAM_INVALID",
  path: "nodes/0/params/key",
  node_id: "compare",
  params: { field: "key", rule: "required" },
};

const draft: Draft = {
  id: "d1",
  prompt: "",
  planner: "template",
  definition: {
    schema_version: 1,
    nodes: [
      {
        id: "compare",
        operation: { id: "compare", version: 1 },
        params: { value: "amount" },
      },
      {
        id: "export",
        operation: { id: "export_csv", version: 1 },
        params: {},
      },
    ],
    edges: [],
    inputs: [
      {
        name: "left_file",
        label: "orders.csv",
        artifact_type: "RawFile",
        columns: ["order_id", "amount"],
        targets: [],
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
  explanation: { key: "templates.reconcile.title", params: {} },
  ai_disclosure: { sent_fields: [], samples_sent: false },
  validation: { valid: false, errors: [missingKey], warnings: [] },
  created_at: "2026-12-10T10:00:00Z",
};

const withKey = (key: string): Draft => ({
  ...draft,
  definition: {
    ...draft.definition,
    nodes: [
      { ...draft.definition.nodes[0], params: { value: "amount", key } },
      draft.definition.nodes[1],
    ],
  },
  validation: { valid: true, errors: [], warnings: [] },
});

const operations = [
  {
    id: "compare",
    version: 1,
    title_key: "operations.compare.title",
    inputs: [],
    outputs: [],
    params_schema: {
      properties: { key: { type: "string" }, value: { type: "string" } },
      required: ["key", "value"],
    },
  },
  {
    id: "export_csv",
    version: 1,
    title_key: "operations.export_csv.title",
    inputs: [],
    outputs: [],
    params_schema: {
      properties: {
        encoding: { type: "string", enum: ["utf-8-sig", "utf-8"] },
      },
    },
  },
];

const url = "/api/v1/workspaces/ws-1/drafts/d1";
const answer = (body: Draft, etag: string) =>
  HttpResponse.json(body, { headers: { ETag: etag } });

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  server.use(
    http.get("/api/v1/auth/me", () =>
      HttpResponse.json({ id: "u1", memberships: [{ id: "ws-1" }] }),
    ),
    http.get("/api/v1/operations", () => HttpResponse.json(operations)),
    http.get(url, () => answer(draft, '"v1"')),
  );
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("draft step settings ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.params;

  async function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          onError={(error) => {
            throw error;
          }}
        >
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <PlannerExplanation draft={draft} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return screen.findByRole<HTMLInputElement>("textbox", {
      name: t.fields.key,
    });
  }

  const save = () => screen.getByRole("button", { name: t.save });
  const type = (input: HTMLElement, value: string) =>
    fireEvent.change(input, { target: { value } });

  it("opens an invalid draft's settings and marks the missing one", async () => {
    const key = await show();
    expect(key.closest("details")!.open).toBe(true);
    expect(key.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(t.required)).toBeTruthy();
    expect(screen.getByText("order_id")).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: t.fields.encoding }),
    ).toBeTruthy();
    expect(save()).toHaveProperty("disabled", true);
  });

  it("saves the whole definition with If-Match, then the new ETag", async () => {
    const sent: { match: string | null; body: unknown }[] = [];
    server.use(
      http.patch(url, async ({ request }) => {
        sent.push({
          match: request.headers.get("If-Match"),
          body: await request.json(),
        });
        return answer(withKey("order_id"), '"v2"');
      }),
    );
    const key = await show();
    type(key, "order_id");
    expect(screen.getByRole("status").textContent).toBe(t.unsaved);
    fireEvent.click(save());
    expect(await screen.findByText(t.saved)).toBeTruthy();
    expect(screen.queryByText(t.required)).toBeNull();
    expect(sent[0]).toEqual({
      match: '"v1"',
      body: { definition: withKey("order_id").definition },
    });

    type(key, "amount");
    fireEvent.click(save());
    await screen.findByText(t.saved);
    expect(sent[1].match).toBe('"v2"');
  });

  it("explains a 412 and reloads the latest version", async () => {
    server.use(
      http.patch(url, () =>
        HttpResponse.json(
          { status: 412, code: "PRECONDITION_FAILED", title: "Stale" },
          { status: 412 },
        ),
      ),
    );
    const key = await show();
    type(key, "mine");
    fireEvent.click(save());
    expect(await screen.findByText(t.conflict)).toBeTruthy();
    expect(key.value).toBe("mine");
    expect(save()).toHaveProperty("disabled", true);

    server.use(http.get(url, () => answer(withKey("theirs"), '"v3"')));
    fireEvent.click(screen.getByRole("button", { name: t.reload }));
    await screen.findByDisplayValue("theirs");
    expect(screen.queryByText(t.conflict)).toBeNull();
  });

  it("shows another failure and keeps what was typed", async () => {
    server.use(
      http.patch(url, () =>
        HttpResponse.json(
          { status: 429, code: "RATE_LIMITED", title: "Slow down" },
          { status: 429 },
        ),
      ),
    );
    const key = await show();
    type(key, "mine");
    fireEvent.click(save());
    expect(
      await screen.findByText(messages.errors.problem.RATE_LIMITED),
    ).toBeTruthy();
    expect(key.value).toBe("mine");
  });
});

describe("parameter values", () => {
  it("picks a control from the schema", () => {
    expect(paramKind({ type: "string", "x-replora-widget": "column" })).toBe(
      "column",
    );
    expect(paramKind({ type: "string", enum: ["a"] })).toBe("enum");
    expect(paramKind({ type: "array", items: { type: "string" } })).toBe(
      "list",
    );
    expect(paramKind({ type: "object" })).toBeUndefined();
  });

  it("splits lists, converts numbers, drops emptied settings", () => {
    const field = (name: string, kind: ParamField["kind"]): ParamField => ({
      nodeId: "compare",
      operation: "compare",
      name,
      kind,
      spec: {},
      required: false,
    });
    const fields = [
      field("numbers", "list"),
      field("limit", "integer"),
      field("value", "text"),
    ];
    const edited = applyEdits(draft.definition, fields, {
      "compare/numbers": "a\n\nb b\n",
      "compare/limit": "3",
      "compare/value": "",
    });
    expect(edited.nodes[0].params).toEqual({
      numbers: ["a", "b b"],
      limit: 3,
    });
    expect(edited.nodes[1]).toEqual(draft.definition.nodes[1]);
  });
});
