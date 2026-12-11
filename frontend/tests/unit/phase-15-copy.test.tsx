import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { IssueMessage } from "../../src/components/features/run-review/run-plan";

/** Params as the Phase 15 operations send them (backend feat/p15-7-pipelines). */
const ISSUES: Record<string, Record<string, unknown>> = {
  PDF_INVALID: {},
  PDF_NEEDS_OCR: {},
  PDF_TOO_MANY_PAGES: { pages: 140, limit: 100 },
  PDF_TIMEOUT: { seconds: 60 },
  PDF_PAGES_WITHOUT_TEXT: { pages: [3, 7], count: 2 },
  PDF_TEXT_ORDER_UNCERTAIN: { pages: [3, 7] },
  DOCUMENT_EMPTY: {},
  DOCUMENT_INVALID: {},
  DOCX_OBJECTS_IGNORED: { count: 4 },
  DOCX_PARTS_IGNORED: { parts: ["footer", "header"] },
  PPTX_OBJECTS_IGNORED: { count: 1 },
  TABLE_NOT_FOUND: { table: 3, tables: 2, slide: 5 },
  TABLE_DUPLICATE_HEADER: { columns: ["amount", "المبلغ"] },
  TABLE_MERGED_CELLS: { cells: ["R2C1", "R3C1"] },
  TABLES_IGNORED: { count: 2 },
};

function message(
  locale: "en" | "ar",
  code: string,
  params: Record<string, unknown>,
) {
  const view = render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : ar}
      onError={(error) => {
        throw error;
      }}
    >
      <QueryClientProvider client={new QueryClient()}>
        <IssueMessage issue={{ code, path: "file", params }} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  const text = view.container.textContent;
  view.unmount();
  return text;
}

describe.each(["en", "ar"] as const)("Phase 15 copy (%s)", (locale) => {
  const generic = (locale === "en" ? en : ar).runReview.genericIssue;

  it.each(Object.entries(ISSUES))("%s is a full sentence", (code, params) => {
    const text = message(locale, code, params);
    expect(text).not.toBe(generic);
    expect(text).not.toContain("errors.");
    expect(text).not.toContain("{");
  });

  it("isolates each listed value so it reads left to right", () => {
    const text = message(locale, "TABLE_MERGED_CELLS", {
      cells: ["R2C1", "R3C1"],
    });
    expect(text).toContain("⁨R2C1⁩");
    expect(text).toContain("⁨R3C1⁩");
  });

  it("shows the numbers it was given", () => {
    const text = message(locale, "PDF_TOO_MANY_PAGES", {
      pages: 1400,
      limit: 100,
    });
    expect(text).toContain("1,400");
    expect(text).toContain("100");
  });
});
