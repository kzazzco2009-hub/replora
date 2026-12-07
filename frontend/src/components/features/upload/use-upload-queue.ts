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
      const selectedCount = items.length + files.length;
      const newItems = files.map((file): UploadItem & { file: File } => ({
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
    [items.length, patchItem, startUpload],
  );

  const removeItem = useCallback(
    (id: string) => {
      controllers.get(id)?.abort();
      controllers.delete(id);
      setItems((current) => current.filter((item) => item.id !== id));
    },
    [controllers],
  );

  const retryItem = useCallback(
    (item: UploadItem) => {
      patchItem(item.id, { status: "uploading", progress: 0 });
      startUpload(item);
    },
    [patchItem, startUpload],
  );

  return { items, addFiles, removeItem, retryItem };
}
