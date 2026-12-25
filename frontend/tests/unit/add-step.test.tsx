import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DraftParams } from "../../src/components/features/describe/draft-params";
import type { Draft } from "../../src/lib/api/drafts";
import { server } from "../msw/server";

const url = "/api/v1/workspaces/ws-1/drafts/d1";
const column = { type: "string", "x-replora-widget": "column" };
const columns = { type: "array", items: column };
const operation = (
  id: string,
  properties: object,
  required: string[] = [],
) => ({
  id,
  version: 1,
  title_key: `operations.${id}.title`,
  inputs: [],
  outputs: [],
  params_schema: { properties, required },
});
const operations = [
  operation("select_columns", { columns }, ["columns"]),
  operation("filter_rows", { column, value: { type: "string" } }, ["column"]),
];

let definition: Draft["definition"];
let sent: Draft["definition"][];

const draft = () => ({
  id: "d1",
  prompt: "",
  planner: "template",
  definition,
  explanation: { key: "plans.choose_columns", params: {}, text: "" },
  ai_disclosure: { sent_fields: [], samples_sent: false },
  validation: { valid: true, errors: [], warnings: [] },
});

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  document.cookie = "replora_csrf=test-token";
  sent = [];
  definition = {
    schema_version: 1,
    nodes: [
      { id: "file", operation: { id: "parse_csv", version: 1 }, params: {} },
      {
        id: "step",
        operation: { id: "select_columns", version: 1 },
        params: { columns: ["id", "city"] },
      },
      { id: "export", operation: { id: "export_csv", version: 1 }, params: {} },
    ],
    edges: [
      {
        source: { node_id: "file", port: "table" },
        target: { node_id: "step", port: "table" },
      },
      {
        source: { node_id: "step", port: "table" },
        target: { node_id: "export", port: "table" },
      },
    ],
    inputs: [
      {
        name: "file",
        label: "orders.csv",
        artifact_type: "RawFile",
        columns: ["id", "city", "amount"],
        targets: [{ node_id: "file", port: "file" }],
      },
    ],
    outputs: [],
  } as unknown as Draft["definition"];
  server.use(
    http.get("/api/v1/auth/me", () =>
      HttpResponse.json({ id: "u1", memberships: [{ id: "ws-1" }] }),
    ),
    http.get("/api/v1/operations", () => HttpResponse.json(operations)),
    http.get(url, () =>
      HttpResponse.json(draft(), { headers: { ETag: '"v1"' } }),
    ),
    http.patch(url, async ({ request }) => {
      definition = ((await request.json()) as Draft).definition;
      sent.push(definition);
      return HttpResponse.json(draft(), { headers: { ETag: '"v2"' } });
    }),
  );
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("the steps of a plan ($dir)", ({ dir, locale, messages }) => {
  const t = messages.describe.steps;
  const title = messages.operations.filter_rows.title;
  const number = new Intl.NumberFormat(locale).format(3);
  const removeName = (step: string, at = number) =>
    t.removeStep.replace("{number}", at).replace("{step}", step);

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
    return screen.findByRole("combobox", { name: t.step });
  }
  async function addFilter(shown = show()) {
    fireEvent.keyDown(await shown, { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: title }));
    fireEvent.click(screen.getByRole("button", { name: t.addButton }));
    await waitFor(() => expect(sent).toHaveLength(1));
  }

  it("adds a step just before the result and moves to its settings", async () => {
    await addFilter();
    expect(sent[0].nodes.map(({ id }) => id)).toEqual([
      "file",
      "step",
      "added_1",
      "export",
    ]);
    await waitFor(() =>
      expect(document.activeElement?.id).toBe("step-added_1"),
    );
  });

  it("the new step offers only the columns that reach it", async () => {
    await addFilter();
    const picker = await screen.findByRole("combobox", {
      name: messages.describe.params.fields.column,
    });
    fireEvent.keyDown(picker, { key: "Enter" });
    const names = (await screen.findAllByRole("option")).map(
      (option) => option.textContent,
    );
    expect(names).toEqual(["id", "city"]);
  });

  it("keeps the settings typed before the step was added", async () => {
    const step = await show();
    fireEvent.click(screen.getByRole("checkbox", { name: "city" }));
    await addFilter(Promise.resolve(step));
    expect(sent[0].nodes[1].params).toEqual({ columns: ["id"] });
  });

  it("removes a step and joins what was around it", async () => {
    await addFilter();
    fireEvent.click(
      await screen.findByRole("button", { name: removeName(title) }),
    );
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1].edges).toHaveLength(2);
    expect(sent[1].nodes.map(({ id }) => id)).toEqual([
      "file",
      "step",
      "export",
    ]);
  });

  it("a read or an export can't be removed", async () => {
    await show();
    const start = t.removeStep.split("{")[0];
    expect(
      screen
        .getAllByRole("button")
        .filter((b) => b.getAttribute("aria-label")?.startsWith(start)),
    ).toHaveLength(1);
  });
});
