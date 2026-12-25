import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { comparedFiles } from "../../src/components/features/results/report-labels";
import { RunResults } from "../../src/components/features/results/run-results";
import type { Run } from "../../src/lib/api/runs";
import { artifact } from "../msw/handlers/results";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

const op = (id: string, operation: string) => ({
  id,
  operation: { id: operation, version: 1 },
  params: {},
});
const edge = (from: string, to: string, port: string) => ({
  source: { node_id: from, port: "table" },
  target: { node_id: to, port },
});
const input = (node_id: string, label: string) => ({
  name: node_id,
  label,
  artifact_type: "RawFile" as const,
  columns: [],
  targets: [{ node_id, port: "file" }],
});

/** Reads two files, cleans the first one, and compares them. */
const compared = (left: string, right: string): Run => ({
  ...run,
  state: "SUCCEEDED",
  summary: { matched: 2, value_diff: 1, missing_left: 1, missing_right: 1 },
  definition: {
    ...run.definition,
    nodes: [
      op("l", "parse_csv"),
      op("clean", "normalize"),
      op("r", "parse_csv"),
      op("compare", "compare"),
    ],
    edges: [
      edge("l", "clean", "table"),
      edge("clean", "compare", "left"),
      edge("r", "compare", "right"),
    ],
    inputs: [input("r", right), input("l", left)],
  },
});
const saved = (from: Run): Run => ({
  ...from,
  definition: { ...from.definition, workflow_version: 1 },
});

describe("comparedFiles", () => {
  it("names each side's file, through the steps in between", () => {
    expect(comparedFiles(compared("orders.csv", "payments.csv"))).toEqual({
      left: "orders.csv",
      right: "payments.csv",
    });
  });

  it("names nothing when the names can't be trusted or are the same", () => {
    expect(comparedFiles(run)).toEqual({});
    expect(comparedFiles(compared("a.csv", "a.csv"))).toEqual({});
    // A saved version keeps the names of the files it was planned with.
    expect(comparedFiles(saved(compared("a.csv", "b.csv")))).toEqual({});
  });
});

const names = [
  "order_id",
  "status",
  "left_amount",
  "right_amount",
  "difference",
  "left_file",
  "left_member",
  "left_row",
  "right_file",
  "right_member",
  "right_row",
  "operations",
];

describe.each([
  { locale: "en", messages: en },
  { locale: "ar", messages: ar },
] as const)("a comparison report ($locale)", ({ locale, messages }) => {
  const labels = messages.results;

  function show(shown: Run, columns = names) {
    server.use(
      http.get(`/api/v1/workspaces/ws-1/runs/${RUN_ID}`, () =>
        HttpResponse.json(shown),
      ),
      http.get(
        `/api/v1/workspaces/ws-1/runs/${RUN_ID}/outputs/${artifact.id}/preview`,
        () =>
          HttpResponse.json({
            columns: columns.map((name) => ({
              name,
              type: "string",
              nullable: true,
            })),
            rows: [
              {
                row: 0,
                status: "missing_left",
                cells: columns.map((_, index) =>
                  index === 1 ? "missing_left" : "x",
                ),
              },
            ],
            total: 1,
            offset: 0,
          }),
      ),
    );
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={new QueryClient()}>
          <RunResults wsId="ws-1" runId={RUN_ID} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
    return screen.findByRole("table");
  }
  const headers = (table: HTMLElement) =>
    within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);

  it("says in which file a row is missing and shows no internal names", async () => {
    const table = await show(compared("orders.csv", "payments.csv"));
    const missing = labels.statuses.missing_left.replace(
      "{file}",
      "orders.csv",
    );
    // The summary, the tab and the row.
    expect(screen.getAllByText(missing)).toHaveLength(3);
    expect(within(table).queryByText("missing_left")).toBeNull();
    const shown = headers(table);
    expect(shown.filter((text) => /left_|right_/.test(text ?? ""))).toEqual([]);
    expect(shown.filter((text) => text === labels.status)).toHaveLength(1);
    expect(shown).toContain(
      labels.report.value
        .replace("{column}", "amount")
        .replace("{file}", "payments.csv"),
    );
  });

  it("falls back to first and second file for a saved workflow", async () => {
    const table = await show(saved(compared("jan.csv", "jan-pay.csv")));
    expect(
      within(table).getByText(
        labels.statuses.missing_left.replace("{file}", labels.report.first),
      ),
    ).toBeTruthy();
    expect(headers(table)).toContain(labels.report.firstFile);
  });

  it("leaves any other table's columns alone", async () => {
    const own = ["status", "left_amount"];
    const table = await show(compared("a.csv", "b.csv"), own);
    expect(headers(table)).toEqual(expect.arrayContaining(own));
  });
});
