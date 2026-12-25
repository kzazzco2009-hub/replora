/** `operation_codes` from contracts/error-codes.json. Keep in sync; the parity test checks it. */
export const OPERATION_CODES = [
  "CSV_EMPTY",
  "CSV_DUPLICATE_HEADER",
  "CSV_ROW_RAGGED",
  "JSON_INVALID",
  "JSON_NOT_ARRAY",
  "JSON_EMPTY",
  "JSON_DUPLICATE_KEY",
  "JSON_TOO_DEEP",
  "JSON_KEYS_MIXED",
  "ZIP_MEMBER_MISSING",
  "COLUMN_MISSING",
  "COLUMN_CLASH",
  "COLUMNS_DIFFER",
  "NUMBER_INVALID",
  "DATE_INVALID",
  "DATE_AMBIGUOUS",
  "KEY_DUPLICATED",
  "SCHEMA_DRIFT",
  "FILE_INTEGRITY",
  "TXT_EMPTY",
  "SHEET_EMPTY",
  "SHEET_NOT_FOUND",
  "SHEET_DUPLICATE_HEADER",
  "SHEET_TOO_LARGE",
  "TABLE_TOO_LARGE",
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
  "DOCUMENT_TOO_LARGE",
  "DOCX_OBJECTS_IGNORED",
  "DOCX_PARTS_IGNORED",
  "PPTX_OBJECTS_IGNORED",
  "PPTX_TOO_MANY_SLIDES",
  "TABLE_NOT_FOUND",
  "TABLE_DUPLICATE_HEADER",
  "TABLE_MERGED_CELLS",
  "TABLES_IGNORED",
  "NODE_TIMEOUT",
  "OUTPUT_TOO_LARGE",
  "FILTER_VALUE_INVALID",
  "FILTER_UNREADABLE",
  "SORT_UNREADABLE",
  "COLUMNS_NONE_LEFT",
  "COLUMN_EXISTS",
  "LOOKUP_KEY_DUPLICATED",
  "LOOKUP_UNMATCHED",
  "GROUP_UNREADABLE",
  "PIVOT_TOO_MANY_COLUMNS",
  "FORMULA_UNREADABLE",
  "CLEAN_EMPTIED",
  "ZIP_MEMBERS_SKIPPED",
  "ZIP_NO_TABLES",
  "OCR_LOW_CONFIDENCE",
  "OCR_ARABIC_REVIEW",
  "OCR_PAGES_WITHOUT_TEXT",
  "OCR_NO_TEXT",
  "OCR_TOO_MANY_PAGES",
  "OCR_TIMEOUT",
  "OCR_IMAGE_TOO_LARGE",
  "OCR_INVALID",
] as const;

export type OperationCode = (typeof OPERATION_CODES)[number];

/** Used when a run issue's `code` isn't one of `OPERATION_CODES`. */
export const GENERIC_OPERATION_MESSAGE_KEY = "errors.generic";

const OPERATION_MESSAGE_KEYS: {
  readonly [K in OperationCode]: `errors.operation.${K}`;
} = Object.fromEntries(
  OPERATION_CODES.map((code) => [code, `errors.operation.${code}`]),
) as never;

export function isOperationCode(code: string): code is OperationCode {
  return (OPERATION_CODES as readonly string[]).includes(code);
}

/**
 * Maps a run issue's `code` (params.error on a NODE_FAILED run_codes entry,
 * or a draft/node issue) to a message key, for the caller to look up
 * translated text with. The issue's own params (column, rows, ...) are
 * rendered by the caller; this never reads server-internal detail text.
 */
export function operationMessageKey(code: string): string {
  return isOperationCode(code)
    ? OPERATION_MESSAGE_KEYS[code]
    : GENERIC_OPERATION_MESSAGE_KEY;
}

/** Exported for the parity test; not meant for other callers. */
export { OPERATION_MESSAGE_KEYS };
