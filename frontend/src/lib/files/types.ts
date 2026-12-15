import {
  FileArchive,
  FileCode,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback } from "react";
import type { components } from "@/lib/api/schema";

/** Every `File.detected_type` the generated schema allows. */
export type FileType = NonNullable<
  components["schemas"]["File"]["detected_type"]
>;

/**
 * One entry per schema value. A value added to the schema without an entry
 * here fails typecheck; add its icon here and `fileTypes.<value>` to both
 * message files.
 */
export const FILE_TYPE_ICONS: { readonly [K in FileType]: LucideIcon } = {
  csv: FileSpreadsheet,
  json: FileJson,
  zip: FileArchive,
  xlsx: FileSpreadsheet,
  xls: FileSpreadsheet,
  xml: FileCode,
  txt: FileText,
  pdf: FileText,
  docx: FileText,
  pptx: FileText,
  png: FileImage,
  jpg: FileImage,
  webp: FileImage,
};

export const FILE_TYPES = Object.keys(FILE_TYPE_ICONS) as FileType[];

/**
 * The file picker's filter: every supported type, plus the old Office and macro
 * formats, which the server refuses with a message that says what to do. The
 * server still checks the content, never the extension.
 */
export const UPLOAD_ACCEPT = [
  ...FILE_TYPES,
  "doc",
  "ppt",
  "xlsm",
  "docm",
  "pptm",
]
  .map((extension) => `.${extension}`)
  .join(",");

export function isFileType(value: unknown): value is FileType {
  return typeof value === "string" && Object.hasOwn(FILE_TYPE_ICONS, value);
}

export const fileTypeIcon = (type: FileType) => FILE_TYPE_ICONS[type];

/** Localized names of the types; unknown or missing types give `undefined`. */
export function useFileTypeLabel() {
  const t = useTranslations("fileTypes");
  return useCallback(
    (type: string | null | undefined) =>
      isFileType(type) ? t(type) : undefined,
    [t],
  );
}

/** The supported types as one localized list, e.g. "CSV, JSON and ZIP". */
export function useSupportedTypes() {
  const label = useFileTypeLabel();
  const format = useFormatter();
  return format.list(
    FILE_TYPES.flatMap((type) => label(type) ?? []),
    { type: "conjunction" },
  );
}
