"use client";

import { useTranslations } from "next-intl";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import { mapProblem } from "@/lib/api/error-messages";
import { useDeleteFile } from "@/lib/api/files";
import { isApiError } from "@/lib/api/problem";

export interface FileToDelete {
  id: string;
  name: string;
}

/** Confirms deleting one file (S-F2). Mounted only while there is one to ask about. */
export function DeleteFileDialog({
  workspaceId,
  file,
  onClose,
  onDeleted,
}: {
  workspaceId: string;
  file: FileToDelete;
  onClose: () => void;
  onDeleted: (file: FileToDelete) => void;
}) {
  const t = useTranslations();
  const remove = useDeleteFile(workspaceId);
  const errorKey = isApiError(remove.error)
    ? mapProblem(remove.error.problem).messageKey
    : "errors.network";

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("fileList.deleteTitle")}
      closeLabel={t("fileList.deleteClose")}
    >
      <p>{t("fileList.deleteBody")}</p>
      <p className="font-medium">
        <bdi className="wrap-anywhere">{file.name}</bdi>
      </p>
      {remove.isError && <FormAlert title={t(errorKey)} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t("fileList.deleteCancel")}
        </Button>
        <Button
          variant="secondary"
          className="border-missing text-missing"
          disabled={remove.isPending}
          aria-busy={remove.isPending}
          onClick={() =>
            remove.mutate(file.id, { onSuccess: () => onDeleted(file) })
          }
        >
          {t("fileList.deleteConfirm")}
        </Button>
      </div>
    </Dialog>
  );
}
