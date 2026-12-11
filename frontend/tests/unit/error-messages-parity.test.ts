import { describe, expect, it } from "vitest";
import errorCodes from "../../../contracts/error-codes.json";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import {
  GENERIC_ERROR_MESSAGE_KEY,
  mapProblem,
  PROBLEM_CODES,
  PROBLEM_MESSAGE_KEYS,
} from "../../src/lib/api/error-messages";
import {
  VALIDATION_CODES,
  WORKFLOW_CODES,
} from "../../src/lib/api/field-errors";
import {
  GENERIC_OPERATION_MESSAGE_KEY,
  OPERATION_CODES,
  operationMessageKey,
} from "../../src/lib/api/operation-messages";
import type { Problem } from "../../src/lib/api/problem";
import { REJECTION_CODES } from "../../src/lib/api/rejection-messages";

function problem(code: string): Problem {
  return {
    type: "about:blank",
    title: code,
    status: 400,
    code,
    correlation_id: "corr-1",
  };
}

/**
 * Codes we map here ahead of `contracts/error-codes.json` on `main`. A
 * backend PR (from #96 up, e.g. feat/p8.1-resolve) adds these to the
 * contract; each entry is removed once the contract on `main` contains it.
 */
const AHEAD_OF_MAIN_PROBLEM_CODES = [] as const;

/**
 * Same as above, for `rejection_codes`: FILE_MACROS, FILE_ENCRYPTED and FILE_UNSAFE (CR #253,
 * Phase 14) and FILE_LEGACY_OFFICE (CR #273, Phase 15). Remove each once the contract on `main`
 * has it. `FILE_IMAGE_TOO_LARGE` (CR #390, Phase 16) is not mapped yet.
 */
const AHEAD_OF_MAIN_REJECTION_CODES = [
  "FILE_MACROS",
  "FILE_ENCRYPTED",
  "FILE_UNSAFE",
  "FILE_LEGACY_OFFICE",
] as const;

const AHEAD_OF_MAIN_VALIDATION_CODES = [] as const;

/**
 * Same as above, for `operation_codes`: FILE_INTEGRITY (backend #214,
 * S-16) isn't on `main` yet. Remove this entry once #214 lands. The
 * Phase 14 codes (CR #253) are removed once #253 lands, and the Phase 15
 * codes (PDF, DOCX, PPTX, tables; CR #273) once #273 lands.
 */
const AHEAD_OF_MAIN_OPERATION_CODES = [
  "TXT_EMPTY",
  "SHEET_EMPTY",
  "SHEET_NOT_FOUND",
  "SHEET_DUPLICATE_HEADER",
  "SHEET_TOO_LARGE",
  "SHEET_FORMULAS",
  "SHEET_MERGED",
  "SHEETS_IGNORED",
  "SHEET_CELL_ERRORS",
  "XML_INVALID",
  "XML_NO_RECORDS",
  "XML_RECORD_PATH_NOT_FOUND",
  "XML_DUPLICATE_FIELD",
  "XML_TOO_DEEP",
  "XML_NESTED_SKIPPED",
  "XML_FIELDS_MIXED",
  "SHEET_INVALID",
  "XML_ELEMENTS_IGNORED",
  "XLSX_CHARACTERS_REMOVED",
  "PDF_INVALID",
  "PDF_NEEDS_OCR",
  "PDF_TOO_MANY_PAGES",
  "PDF_TIMEOUT",
  "PDF_PAGES_WITHOUT_TEXT",
  "PDF_TEXT_ORDER_UNCERTAIN",
  "DOCUMENT_EMPTY",
  "DOCUMENT_INVALID",
  "DOCX_OBJECTS_IGNORED",
  "DOCX_PARTS_IGNORED",
  "PPTX_OBJECTS_IGNORED",
  "TABLE_NOT_FOUND",
  "TABLE_DUPLICATE_HEADER",
  "TABLE_MERGED_CELLS",
  "TABLES_IGNORED",
] as const;

function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])];
}

describe("error-messages vs contracts/error-codes.json", () => {
  it("maps exactly the contract's problem_codes, no more and no fewer", () => {
    expect([...PROBLEM_CODES].sort()).toEqual(
      Object.keys(errorCodes.problem_codes).sort(),
    );
  });

  it("maps exactly the contract's validation_codes, no more and no fewer", () => {
    expect([...VALIDATION_CODES].sort()).toEqual(
      Object.keys(errorCodes.validation_codes).sort(),
    );
  });

  it("maps exactly the contract's operation_codes, plus any not-yet-landed AHEAD_OF_MAIN_OPERATION_CODES", () => {
    expect([...OPERATION_CODES].sort()).toEqual(
      union(
        Object.keys(errorCodes.operation_codes),
        AHEAD_OF_MAIN_OPERATION_CODES,
      ).sort(),
    );
  });

  it("maps exactly the contract's rejection_codes, plus any not-yet-landed AHEAD_OF_MAIN_REJECTION_CODES", () => {
    expect([...REJECTION_CODES].sort()).toEqual(
      union(
        Object.keys(errorCodes.rejection_codes),
        AHEAD_OF_MAIN_REJECTION_CODES,
      ).sort(),
    );
  });
});

/** Where each contract group's copy lives. A new group fails the test below. */
const COPY_NAMESPACES: Record<string, string> = {
  problem_codes: "errors.problem",
  validation_codes: "errors.validation",
  rejection_codes: "errors.rejection",
  operation_codes: "errors.operation",
  run_codes: "errors.run",
  workflow_codes: "errors.workflow",
  planner_codes: "errors.planner",
};

/** The one code whose copy is not under its group's namespace: the planner step shows it. */
const COPY_ELSEWHERE: Record<string, string> = {
  "errors.planner.AI_FALLBACK": "describe.ai.fallback",
};

const groups = Object.entries(errorCodes).filter(([group]) =>
  group.endsWith("_codes"),
);

function copyAt(messages: object, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) => (node as Record<string, unknown> | undefined)?.[key],
      messages,
    );
}

describe("every contract code has copy (T9.4)", () => {
  it("knows every code group in the contract", () => {
    expect(groups.map(([group]) => group).sort()).toEqual(
      Object.keys(COPY_NAMESPACES).sort(),
    );
  });

  it.each([
    ["en", en],
    ["ar", ar],
  ])("%s.json has a message for each code", (_locale, messages) => {
    const missing = groups.flatMap(([group, codes]) =>
      Object.keys(codes)
        .map((code) => `${COPY_NAMESPACES[group]}.${code}`)
        .filter((path) => !copyAt(messages, COPY_ELSEWHERE[path] ?? path)),
    );
    expect(missing).toEqual([]);
  });

  it("maps exactly the contract's workflow_codes", () => {
    expect([...WORKFLOW_CODES].sort()).toEqual(
      Object.keys(errorCodes.workflow_codes).sort(),
    );
  });

  it.each([
    ["run", errorCodes.run_codes],
    ["workflow", errorCodes.workflow_codes],
    ["planner", errorCodes.planner_codes],
  ] as const)("has no errors.%s copy for an unknown code", (ns, codes) => {
    for (const messages of [en, ar]) {
      expect(
        Object.keys(messages.errors[ns]).filter((code) => !(code in codes)),
      ).toEqual([]);
    }
  });
});

describe("error message keys exist in both locales", () => {
  it.each(PROBLEM_CODES)("en.json has errors.problem.%s", (code) => {
    expect(en.errors.problem).toHaveProperty(code);
  });

  it.each(PROBLEM_CODES)("ar.json has errors.problem.%s", (code) => {
    expect(ar.errors.problem).toHaveProperty(code);
  });

  it("en.json and ar.json have the generic fallback key", () => {
    expect(en.errors.generic).toBeTruthy();
    expect(ar.errors.generic).toBeTruthy();
  });

  it.each(VALIDATION_CODES)("en.json has errors.validation.%s", (code) => {
    expect(en.errors.validation).toHaveProperty(code);
  });

  it.each(VALIDATION_CODES)("ar.json has errors.validation.%s", (code) => {
    expect(ar.errors.validation).toHaveProperty(code);
  });

  it.each(OPERATION_CODES)("en.json has errors.operation.%s", (code) => {
    expect(en.errors.operation).toHaveProperty(code);
  });

  it.each(OPERATION_CODES)("ar.json has errors.operation.%s", (code) => {
    expect(ar.errors.operation).toHaveProperty(code);
  });

  it.each(REJECTION_CODES)("en.json has errors.rejection.%s", (code) => {
    expect(en.errors.rejection).toHaveProperty(code);
  });

  it.each(REJECTION_CODES)("ar.json has errors.rejection.%s", (code) => {
    expect(ar.errors.rejection).toHaveProperty(code);
  });
});

describe("mapProblem", () => {
  it("maps a known code to its message key and passes the correlation id through", () => {
    const result = mapProblem(problem("NOT_FOUND"));
    expect(result).toEqual({
      messageKey: PROBLEM_MESSAGE_KEYS.NOT_FOUND,
      correlationId: "corr-1",
    });
  });

  it("falls back to the generic key for an unknown code", () => {
    const result = mapProblem(problem("SOME_FUTURE_CODE"));
    expect(result.messageKey).toBe(GENERIC_ERROR_MESSAGE_KEY);
  });

  it("never reads problem.detail", () => {
    const withDetail: Problem = {
      ...problem("NOT_FOUND"),
      detail: "stack trace or internal path",
    };
    const result = mapProblem(withDetail);
    expect(JSON.stringify(result)).not.toContain("stack trace");
  });
});

describe("operationMessageKey", () => {
  it("maps a known code to its message key", () => {
    expect(operationMessageKey("CSV_EMPTY")).toBe("errors.operation.CSV_EMPTY");
  });

  it("falls back to the generic key for an unknown code", () => {
    expect(operationMessageKey("SOME_FUTURE_CODE")).toBe(
      GENERIC_OPERATION_MESSAGE_KEY,
    );
  });
});
