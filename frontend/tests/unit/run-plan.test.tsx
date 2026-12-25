import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import {
  operationIds,
  operationTitleKey,
} from "../../src/components/features/run-review/operation-labels";
import { RunPlan } from "../../src/components/features/run-review/run-plan";
import type { Run, RunIssue } from "../../src/lib/api/runs";
import { operation, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

const ids = [
  "extract_member",
  "parse_csv",
  "parse_json",
  "normalize",
  "map_columns",
  "compare",
  "report_csv",
  "summary_json",
  "bundle_zip",
  "append_rows",
  "export_csv",
  "parse_txt",
  "parse_xlsx",
  "parse_xls",
  "parse_xml",
  "export_xlsx",
  "parse_pdf",
  "parse_docx",
  "document_table",
  "parse_pptx",
  "presentation_text",
  "presentation_table",
  "text_lines",
  "ocr",
  "filter_rows",
  "select_columns",
  "sort_rows",
  "dedupe_rows",
  "clean_text",
  "split_column",
  "merge_columns",
  "append_zip_tables",
  "lookup_columns",
  "group_rows",
  "pivot_table",
  "compute_column",
] as const;

it("has exactly the canonical operation labels in both locales", () => {
  expect(operationIds).toEqual(ids);
  for (const messages of [ar, en]) {
    expect(Object.keys(messages.operations).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      expect(operationTitleKey(id)).toBe(`operations.${id}.title`);
      expect(messages.operations[id].title.trim()).toBeTruthy();
    }
  }
});

/** Opens a station's detail, where its ports are listed. */
function openStation(station: HTMLElement) {
  fireEvent.click(within(station).getByRole("button"));
  return screen.findByRole("dialog");
}

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("RunPlan ($dir)", ({ dir, locale, messages }) => {
  it("lists localized steps in dependency order with ports and warnings", async () => {
    const first = run.definition.nodes[0];
    const result = {
      ...run,
      definition: {
        ...run.definition,
        nodes: [
          {
            ...first,
            id: "second",
            operation: { id: "unknown-raw-id", version: 1 },
          },
          first,
        ],
        edges: [
          {
            source: { node_id: first.id, port: "table" },
            target: { node_id: "second", port: "file" },
          },
        ],
      },
    };
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <RunPlan run={result} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );

    const rail = await screen.findByRole("list", {
      name: messages.runReview.pipeline,
    });
    expect(rail.closest("[dir]")?.getAttribute("dir")).toBe(dir);
    const cards = within(rail).getAllByRole("article");
    expect(
      within(cards[0]).getByRole("heading", {
        name: messages.operations.parse_csv.title,
      }),
    ).toBeTruthy();
    expect(
      within(cards[0]).getByText(messages.errors.validation.MISSING),
    ).toBeTruthy();
    expect(
      within(cards[1]).getByRole("heading", {
        name: messages.runReview.unknownOperation,
      }),
    ).toBeTruthy();
    expect(rail.textContent).not.toContain("unknown-raw-id");
    const detail = await openStation(cards[0]);
    // Ports show their localized label, never the raw id (P11 F-11).
    expect(within(detail).queryByText("file")).toBeNull();
    expect(within(detail).queryByText("table")).toBeNull();
    // A block <bdi> resolves to ltr and sits at the left edge under right-aligned Arabic labels (P11 F-11).
    for (const port of [
      messages.runReview.ports.file,
      messages.runReview.ports.table,
    ]) {
      const isolate = within(detail).getByText(port);
      expect(isolate.tagName).toBe("BDI");
      expect(isolate.className).not.toContain("block");
      expect(isolate.parentElement?.tagName).toBe("DIV");
    }
  });

  it("numbers the inputs of a multi-table operation from 1", async () => {
    server.use(
      http.get("/api/v1/operations", () =>
        HttpResponse.json([
          {
            ...operation,
            inputs: ["in_0", "in_9"].map((name) => ({
              name,
              artifact_type: "TabularArtifact",
              required: false,
            })),
          },
        ]),
      ),
    );
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={run} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );

    const table = locale === "en" ? "Table" : "الجدول";
    const detail = await openStation(await screen.findByRole("article"));
    for (const n of [1, 10]) {
      expect(within(detail).getByText(`${table} ${n}`).tagName).toBe("BDI");
    }
    expect(within(detail).queryByText(/in_\d/)).toBeNull();
  });

  it("names the two compared files first and second, not left and right", () => {
    const { left, right } = messages.runReview.ports;
    expect([left, right]).toEqual(
      locale === "en"
        ? ["First file", "Second file"]
        : ["الملف الأول", "الملف الثاني"],
    );
  });

  it("falls back to the raw id for a port it has no label for", async () => {
    server.use(
      http.get("/api/v1/operations", () =>
        HttpResponse.json([
          {
            ...operation,
            outputs: [
              {
                name: "mystery_port",
                artifact_type: "TabularArtifact",
                required: true,
              },
            ],
          },
        ]),
      ),
    );
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={run} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const detail = await openStation(await screen.findByRole("article"));
    expect(within(detail).getByText("mystery_port").tagName).toBe("BDI");
    expect(
      within(detail).getByText(messages.runReview.ports.file),
    ).toBeTruthy();
  });

  function showPlan(reviewIssues: RunIssue[], state: Run["state"]) {
    const result: Run = {
      ...run,
      state,
      nodes: run.nodes.map((node) => ({ ...node, warnings: [] })),
      review_issues: reviewIssues,
    };
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={result} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return screen.findByRole("article");
  }
  const onNode = { code: "MISSING", path: "x", params: {}, node_id: "read" };
  const offNode = { code: "INVALID_EMAIL", path: "y", params: {} };

  it("maps a review issue to its node, with a text marker and the localized message", async () => {
    const station = await showPlan([onNode, offNode], "NEEDS_REVIEW");
    expect(
      within(station).getByText(messages.errors.validation.MISSING),
    ).toBeTruthy();
    expect(
      within(station).getByText(locale === "en" ? "1 issue" : "مشكلة واحدة"),
    ).toBeTruthy();
    expect(station.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(
      within(station).queryByText(messages.errors.validation.INVALID_EMAIL),
    ).toBeNull();
  });

  it("keeps issues without a node in the run-level list", async () => {
    const station = await showPlan([onNode, offNode], "NEEDS_REVIEW");
    const list = screen
      .getByRole("heading", { name: messages.runReview.issues })
      .closest("section");
    expect(
      within(list as HTMLElement).getByText(
        messages.errors.validation.INVALID_EMAIL,
      ),
    ).toBeTruthy();
    expect(station.contains(list)).toBe(false);
  });

  it("shows no marker on a node without issues", async () => {
    const station = await showPlan([offNode], "NEEDS_REVIEW");
    expect(within(station).queryByText(/1 issue|مشكلة/)).toBeNull();
  });

  it("shows a warning once when the run also reviews it (real shapes: node warning at rows, review issue at nodes/1/rows with its options)", async () => {
    const warning = {
      code: "NUMBER_INVALID",
      path: "rows",
      params: { column: "amount" },
    };
    const reviewed = {
      code: "NUMBER_INVALID",
      path: "nodes/1/rows",
      node_id: "read",
      params: { column: "amount", options: ["continue"] },
    };
    const result: Run = {
      ...run,
      state: "NEEDS_REVIEW",
      nodes: run.nodes.map((node) => ({ ...node, warnings: [warning] })),
      review_issues: [reviewed],
    };
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={result} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const station = await screen.findByRole("article");
    expect(
      within(station).getAllByText(messages.errors.operation.NUMBER_INVALID),
    ).toHaveLength(1);
    expect(
      within(station).getByText(locale === "en" ? "1 issue" : "مشكلة واحدة"),
    ).toBeTruthy();
    expect(
      within(station).queryByRole("heading", {
        name: messages.runReview.warnings,
      }),
    ).toBeNull();
    expect(
      within(station).getByRole("heading", {
        name: messages.runReview.nodeReviewIssues,
      }),
    ).toBeTruthy();
  });

  it("keeps a node warning that the run does not review", async () => {
    const warning = {
      code: "NUMBER_INVALID",
      path: "rows",
      params: { column: "amount" },
    };
    const other = {
      code: "DATE_INVALID",
      path: "nodes/1/rows",
      node_id: "read",
      params: { column: "paid_on", options: ["continue"] },
    };
    const result: Run = {
      ...run,
      state: "NEEDS_REVIEW",
      nodes: run.nodes.map((node) => ({ ...node, warnings: [warning] })),
      review_issues: [other],
    };
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <RunPlan run={result} />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const station = await screen.findByRole("article");
    expect(
      within(station).getByText(messages.errors.operation.NUMBER_INVALID),
    ).toBeTruthy();
    expect(
      within(station).getByText(messages.errors.operation.DATE_INVALID),
    ).toBeTruthy();
    expect(
      within(station).getByText(locale === "en" ? "2 issues" : "مشكلتان"),
    ).toBeTruthy();
  });
});
