import type { Run } from "@/lib/api/runs";

export const operationIds = [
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

export function operationTitleKey(id: string) {
  const knownId = operationIds.find((operationId) => operationId === id);
  return knownId ? `operations.${knownId}.title` : undefined;
}

/**
 * The file a read step takes: the label of the input that targets it, on a draft's run only
 * (a saved version keeps the labels of the files it was planned with). Never the node id.
 */
export function nodeFileName(run: Run, nodeId: string) {
  if (run.definition.workflow_version != null) return undefined;
  return run.definition.inputs.find((input) =>
    input.targets.some((target) => target.node_id === nodeId),
  )?.label;
}
