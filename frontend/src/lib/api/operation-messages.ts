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
] as const;

export type OperationCode = (typeof OPERATION_CODES)[number];

/** Used when a run issue's `code` isn't one of `OPERATION_CODES`. */
export const GENERIC_OPERATION_MESSAGE_KEY = "errors.generic";

const OPERATION_MESSAGE_KEYS: {
  readonly [K in OperationCode]: `errors.operation.${K}`;
} = Object.fromEntries(
  OPERATION_CODES.map((code) => [code, `errors.operation.${code}`]),
) as never;

function isOperationCode(code: string): code is OperationCode {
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
