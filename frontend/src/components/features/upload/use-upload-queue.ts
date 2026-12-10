"use client";

import { useCallback, useState } from "react";
import { isApiError, type Problem } from "@/lib/api/problem";
import type { RejectionCode } from "@/lib/api/rejection-messages";
import type { components } from "@/lib/api/schema";
import {
  isUploadExpired,
  uploadFile,
  validateBeforeUpload,
  type Limits,
  type UploadedFile,
  type UploadLimitIssue,
} from "@/lib/api/upload";

export type UploadItemStatus =
  "uploading" | "ready" | "rejected" | "blocked" | "expired" | "error";

export interface UploadItem {
  id: string;
  /** The picked `File`; only name and size for one that was already on the server. */
  file: Pick<File, "name" | "size">;
  status: UploadItemStatus;
  progress: number;
  detectedType?: components["schemas"]["File"]["detected_type"];
  rejectionCode?: RejectionCode;
  blockedIssue?: UploadLimitIssue;
  problem?: Problem;
  /** The server's `File` resource once `complete` resolves (ready or rejected); its `id` is what later steps send on. */
  serverFile?: UploadedFile;
}

/** Two picks are the same file when both the name and the size match. */
const sameFileKey = (file: UploadItem["file"]) => `${file.size}/${file.name}`;

/** A file already on the server (a sample, or one from before a refresh), listed as ready. */
function serverItem(file: UploadedFile): UploadItem {
  return {
    id: file.id,
    file: { name: file.display_name, size: file.size },
    status: "ready",
    progress: 1,
    detectedType: file.detected_type,
    serverFile: file,
  };
}

/** Drives one workspace's upload queue: client pre-check, then intent -> PUT -> complete per file. */
export function useUploadQueue(wsId: string, existing: UploadedFile[] = []) {
  const [items, setItems] = useState<UploadItem[]>(() =>
    existing.map(serverItem),
  );
  const [controllers] = useState(() => new Map<string, AbortController>());
  /** Names left out of the last pick because they are in the list already. */
  const [duplicates, setDuplicates] = useState<string[]>([]);

  const patchItem = useCallback((id: string, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }, []);

  /** Runs intent -> PUT -> complete for one item; every call starts a fresh upload intent. */
  const startUpload = useCallback(
    (item: UploadItem) => {
      const controller = new AbortController();
      controllers.set(item.id, controller);
      // Only picked files are uploaded: a server item is ready and never retried.
      uploadFile(item.file as File, {
        wsId,
        signal: controller.signal,
        onProgress: (fraction) => patchItem(item.id, { progress: fraction }),
      })
        .then((result) => {
          if (result.status === "rejected") {
            patchItem(item.id, {
              status: "rejected",
              rejectionCode: result.rejection_code ?? undefined,
              serverFile: result,
            });
          } else {
            patchItem(item.id, {
              status: "ready",
              detectedType: result.detected_type,
              serverFile: result,
            });
          }
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          patchItem(
            item.id,
            isUploadExpired(error)
              ? { status: "expired" }
              : {
                  status: "error",
                  problem: isApiError(error) ? error.problem : undefined,
                },
          );
        })
        .finally(() => controllers.delete(item.id));
    },
    [controllers, patchItem, wsId],
  );

  const addFiles = useCallback(
    (files: File[], limits: Limits | undefined) => {
      const listed = new Set(items.map(({ file }) => sameFileKey(file)));
      const fresh: File[] = [];
      const skipped = new Set<string>();
      for (const file of files) {
        const key = sameFileKey(file);
        if (listed.has(key)) skipped.add(file.name);
        else fresh.push(file);
        listed.add(key);
      }
      setDuplicates([...skipped]);

      const selectedCount = items.length + fresh.length;
      const newItems = fresh.map((file): UploadItem & { file: File } => ({
        id: crypto.randomUUID(),
        file,
        status: "uploading",
        progress: 0,
      }));
      setItems((current) => [...current, ...newItems]);

      for (const item of newItems) {
        const issue = limits
          ? validateBeforeUpload(item.file, limits, selectedCount)
          : null;
        if (issue) {
          patchItem(item.id, { status: "blocked", blockedIssue: issue });
          continue;
        }

        startUpload(item);
      }
    },
    [items, patchItem, startUpload],
  );

  const retryItem = useCallback(
    (item: UploadItem) => {
      patchItem(item.id, { status: "uploading", progress: 0 });
      startUpload(item);
    },
    [patchItem, startUpload],
  );

  const removeItem = useCallback(
    (id: string, limits?: Limits) => {
      controllers.get(id)?.abort();
      controllers.delete(id);
      const rest = items.filter((item) => item.id !== id);
      setItems((current) => current.filter((item) => item.id !== id));
      setDuplicates((names) =>
        names.filter((name) => rest.some((item) => item.file.name === name)),
      );
      // The rest of an over-the-limit pick goes ahead once the list fits.
      if (limits && rest.length <= limits.max_files_per_run) {
        rest
          .filter((item) => item.blockedIssue === "too_many_files")
          .filter((item) => item.status === "blocked")
          .forEach(retryItem);
      }
    },
    [controllers, items, retryItem],
  );

  return { items, duplicates, addFiles, removeItem, retryItem };
}
