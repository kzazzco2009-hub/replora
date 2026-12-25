import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftParams } from "../../src/components/features/describe/draft-params";
import {
  feedingColumns,
  paramKind,
} from "../../src/components/features/describe/param-values";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";

type Definition = Draft["definition"];

const input = (name: string, node: string, columns: string[] = []) => ({
  name,
  label: `${name}.csv`,
  artifact_type: "RawFile" as const,
  columns,
  targets: [{ node_id: node, port: "file" }],
});
const node = (id: string, operation: string, params = {}) => ({
  id,
  operation: { id: operation, version: 1 },
  params,
});
const edge = (source: string, target: string) => ({
  source: { node_id: source, port: "table" },
  target: { node_id: target, port: "table" },
});

const definition: Definition = {
  schema_version: 1,
  nodes: [
    node("read", "parse_csv"),
    node("clean", "normalize", { numbers: ["amount", "gone"] }),
    node("other", "parse_csv"),
  ],
  edges: [edge("read", "clean")],
  inputs: [
    input("orders", "read", ["order_id", "amount", "paid_on"]),
    input("payments", "other", ["payment_id"]),
  ],
  outputs: [],
  resource_policy: {
    max_files: 10,
    max_file_size: 1,
    node_timeout_seconds: 1,
    run_timeout_seconds: 1,
  },
  review_policy: { on_warning: "review" },
};

const draft = (patch: Partial<Definition> = {}): Draft => ({
  id: "d1",
  prompt: "",
  planner: "template",
  definition: { ...definition, ...patch },
  plan_hash: "0".repeat(64),
  explanation: { key: "templates.reconcile.title", params: {} },
  ai_disclosure: { sent_fields: [], samples_sent: false },
  validation: { valid: false, errors: [], warnings: [] },
  created_at: "2026-12-11T10:00:00Z",
});

const list = (hint?: string) => ({
  type: "array",
  items: { type: "string", ...(hint && { "x-replora-widget": hint }) },
});

const url = "/api/v1/workspaces/ws-1/drafts/d1";

function serve(body: Draft, items = list("column")) {
  server.use(
    http.get("/api/v1/auth/me", () =>
      HttpResponse.json({ id: "u1", memberships: [{ id: "ws-1" }] }),
    ),
    http.get("/api/v1/operations", () =>
      HttpResponse.json([
        {
          id: "normalize",
          version: 1,
          title_key: "operations.normalize.title",
          inputs: [],
          outputs: [],
          params_schema: { properties: { numbers: items } },
        },
      ]),
    ),
    http.get(url, () => HttpResponse.json(body, { headers: { ETag: '"v1"' } })),
  );
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("a list of columns ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.params;

  function show() {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <DraftParams draftId="d1" onSaved={() => {}} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  const picker = () => screen.findByRole("group", { name: t.fields.numbers });
  const boxes = (group: HTMLElement) =>
    within(group)
      .getAllByRole<HTMLInputElement>("checkbox")
      .map((box) => [box.closest("label")!.textContent, box.checked]);

  it("offers the columns of the file feeding the step", async () => {
    serve(draft());
    show();
    // `gone` is in the plan but not in the file: it stays visible. The other file's do not show.
    expect(boxes(await picker())).toEqual([
      ["order_id", false],
      ["amount", true],
      ["paid_on", false],
      ["gone", true],
    ]);
    expect(
      screen.getByText(t.formulaColumn.replace("{column}", "gone")),
    ).toBeTruthy();
  });

  it("saves the ticked columns as a list, and none as no setting", async () => {
    const sent: Definition[] = [];
    serve(draft());
    server.use(
      http.patch(url, async ({ request }) => {
        const body = (await request.json()) as { definition: Definition };
        sent.push(body.definition);
        return HttpResponse.json(draft(body.definition), {
          headers: { ETag: '"v2"' },
        });
      }),
    );
    show();
    const group = await picker();
    const tick = (name: string) =>
      fireEvent.click(within(group).getByRole("checkbox", { name }));
    const save = () =>
      fireEvent.click(screen.getByRole("button", { name: t.save }));
    tick("paid_on");
    tick("gone");
    save();
    await screen.findByText(t.savedInvalid);
    expect(sent[0].nodes[1].params).toEqual({
      numbers: ["amount", "paid_on"],
    });
    tick("amount");
    tick("paid_on");
    save();
    await screen.findByText(t.savedInvalid);
    expect(sent[1].nodes[1].params).toEqual({});
  });

  it.each([
    ["the hint is absent", draft(), list()],
    [
      "the file's columns are unknown",
      draft({ inputs: [input("orders", "read")] }),
      list("column"),
    ],
  ])("is typed one per line when %s", async (_, body, items) => {
    serve(body, items);
    show();
    const text = await screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: t.fields.numbers,
    });
    expect(text.value).toBe("amount\ngone");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("column lists", () => {
  it("is picked only with the column hint on the items", () => {
    expect(paramKind(list("column"))).toBe("columns");
    expect(paramKind(list("other"))).toBe("list");
    expect(paramKind(list())).toBe("list");
  });

  it("follows the edges back to the files", () => {
    const chain: Definition = {
      ...definition,
      edges: [edge("read", "clean"), edge("clean", "last")],
    };
    expect(feedingColumns(chain, "last")).toEqual([
      "order_id",
      "amount",
      "paid_on",
    ]);
    expect(feedingColumns(chain, "other")).toEqual(["payment_id"]);
  });
});
