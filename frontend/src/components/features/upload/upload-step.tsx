"use client";

import { UploadCloud } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLimits, type Limits } from "@/lib/api/upload";
import { UPLOAD_ACCEPT, useFileTypeLabel } from "@/lib/files/types";
import { useFormatters } from "@/lib/use-formatters";
import { FileRow } from "./file-row";
import type { UploadItem } from "./use-upload-queue";

export interface UploadStepProps {
  items: UploadItem[];
  /** Names the last pick left out as already listed. */
  duplicates: string[];
  addFiles: (files: File[], limits: Limits | undefined) => void;
  removeItem: (id: string, limits?: Limits) => void;
  retryItem: (item: UploadItem) => void;
}

/**
 * design.md "New run, Upload": drop zone (the empty state) plus a file
 * picker and per-file rows. The queue itself (`items`/`addFiles`/
 * `removeItem`) is owned by `NewRunWizard`, not this component, so it
 * survives moving on to the Describe step.
 */
export function UploadStep({
  items,
  duplicates,
  addFiles,
  removeItem,
  retryItem,
}: UploadStepProps) {
  const t = useTranslations();
  const { formatBytes, formatNumber } = useFormatters();
  const fileTypeLabel = useFileTypeLabel();
  const inputRef = useRef<HTMLInputElement>(null);
  const browseId = useId();
  const { data: limits } = useLimits();
  const [dragOver, setDragOver] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const previousStatuses = useRef(new Map<string, string>());

  useEffect(() => {
    for (const item of items) {
      const previous = previousStatuses.current.get(item.id);
      if (previous !== item.status && item.status !== "uploading") {
        previousStatuses.current.set(item.id, item.status);
        const label =
          item.status === "ready"
            ? t("upload.ready", {
                type: fileTypeLabel(item.detectedType) ?? "",
              })
            : item.status === "rejected"
              ? t("upload.rejected")
              : item.status === "expired"
                ? t("upload.expired")
                : t("upload.failed");
        setAnnouncement(`${item.file.name}: ${label}`);
      }
    }
  }, [items, t, fileTypeLabel]);

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    addFiles(Array.from(fileList), limits);
  }

  /** Files picked in the server's HTML, before React listened for the change. */
  const takeEarlyFiles = useEffectEvent((input: HTMLInputElement) => {
    handleFiles(input.files);
    input.value = "";
  });
  useEffect(() => takeEarlyFiles(inputRef.current!), []);

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          handleFiles(event.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-3 rounded-panel border-2 border-dashed p-8 text-center ${
          dragOver ? "border-petrol bg-surface-raised" : "border-line"
        }`}
      >
        <UploadCloud
          aria-hidden="true"
          size={32}
          strokeWidth={1.5}
          className="text-ink-muted"
        />
        <p className="text-sm text-ink-muted">{t("upload.dropHint")}</p>
        <Button
          id={browseId}
          variant="secondary"
          onClick={() => inputRef.current?.click()}
        >
          {t("upload.browse")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          aria-labelledby={browseId}
          multiple
          accept={UPLOAD_ACCEPT}
          className="sr-only"
          onChange={(event) => {
            handleFiles(event.target.files);
            event.target.value = "";
          }}
        />
        {limits ? (
          <p className="text-xs text-ink-muted">
            {t("upload.limitsHint", {
              maxFiles: formatNumber(limits.max_files_per_run),
              maxSize: formatBytes(limits.max_file_size),
            })}
          </p>
        ) : null}
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Always there, so it is announced; the margin cancels the gap while it is empty. */}
      <div aria-live="polite" className="text-sm text-ink-muted empty:-mt-4">
        {duplicates.map((name) => (
          // Isolated, so an Arabic sentence keeps its order around the file name.
          <p key={name}>
            {t("upload.alreadyAdded", { name: `\u2068${name}\u2069` })}
          </p>
        ))}
      </div>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <FileRow
              key={item.id}
              item={item}
              onRemove={(id) => removeItem(id, limits)}
              onRetry={retryItem}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
