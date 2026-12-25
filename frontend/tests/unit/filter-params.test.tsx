import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftParams } from "../../src/components/features/describe/draft-params";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const text = { type: "string" };
const operation = {
  id: "filter_rows",
  version: 1,
  title_key: "operations.filter_rows.title",
  inputs: [],
  outputs: [],
  params_schema: {
    properties: {
      column: { ...text, "x-replora-widget": "column" },
      test: {
        ...text,
        enum: ["contains", "one_of", "empty", "greater", "between"],
      },
      value: text,
      values: { type: "array", items: text },
      upper: text,
      as: { ...text, enum: ["text", "number", "date"], default: "text" },
    },
    required: ["column", "test"],
  },
};

const url = "/api/v1/workspaces/ws-1/drafts/d1";
let test: string;
let sent: Draft["definition"] | undefined;
let restorePolyfills: () => void;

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
          operation: { id: "filter_rows", version: 1 },
          params: { column: "amount", ...(test ? { test } : {}) },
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
    explanation: { key: "plans.filter", params: { file: "orders.csv" } },
    ai_disclosure: { sent_fields: [], samples_sent: false },
    validation: { valid: false, errors: [], warnings: [] },
    created_at: "2026-12-25T10:00:00Z",
  };
}

afterEach(() => restorePolyfills());
beforeEach(() => {
  restorePolyfills = installSelectJsdomPolyfills();
  document.cookie = "replora_csrf=test-token";
  sent = undefined;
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
] as const)("filter settings ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.params;

  async function show(condition: string) {
    test = condition;
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <DraftParams draftId="d1" onSaved={() => {}} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    await screen.findByRole("combobox", { name: t.fields.test });
  }
  const value = () =>
    screen.queryByRole("textbox", { name: t.fields.filter_rows_value });
  const upper = () => screen.queryByRole("textbox", { name: t.fields.upper });
  const values = () => screen.queryByRole("textbox", { name: t.fields.values });
  const save = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: t.save });

  it.each([
    ["contains", [true, false, false]],
    ["between", [true, true, false]],
    ["one_of", [false, false, true]],
    ["empty", [false, false, false]],
  ])("%s shows only the settings it uses", async (condition, expected) => {
    await show(condition as string);
    expect([value(), upper(), values()].map(Boolean)).toEqual(expected);
  });

  it("does not save 'greater than' while the cells are read as text", async () => {
    await show("greater");
    fireEvent.change(value()!, { target: { value: "1000" } });
    expect(screen.getByText(t.orderedText)).toBeTruthy();
    expect(save().disabled).toBe(true);

    fireEvent.click(screen.getByRole("combobox", { name: t.fields.as }));
    fireEvent.click(screen.getByRole("option", { name: t.options.number }));
    expect(screen.queryByText(t.orderedText)).toBeNull();
    fireEvent.click(save());
    await waitFor(() =>
      expect(sent?.nodes[0].params).toEqual({
        column: "amount",
        test: "greater",
        value: "1000",
        as: "number",
      }),
    );
  });

  it("asks for the value a condition needs", async () => {
    await show("contains");
    expect(screen.getByText(t.required)).toBeTruthy();
    fireEvent.change(value()!, { target: { value: "cairo" } });
    expect(screen.queryByText(t.required)).toBeNull();
    expect(save().disabled).toBe(false);
  });
});
