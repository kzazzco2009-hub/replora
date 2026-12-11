"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  SaveDialog,
  WorkflowLink,
  useSaveKey,
} from "@/components/features/workflows/save-workflow";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api/problem";
import { useMe } from "@/lib/api/use-me";
import { useWorkflow, type Workflow } from "@/lib/api/workflows";
import { readSavedRun, writeSavedRun } from "@/lib/saved-runs";

/**
 * "Save as workflow" for a finished run of a draft; once saved, a link to that workflow.
 * A viewer is not offered the button (`workflows.save` is owner, admin and member, in
 * `backend/app/auth/permissions.py`); the API enforces it, this only hides it. A viewer still
 * sees the status and link of a workflow already saved from the run.
 */
export function SaveRunWorkflow({
  wsId,
  runId,
  draftId,
}: {
  wsId: string;
  runId: string;
  draftId: string;
}) {
  const t = useTranslations("saveWorkflow");
  const role = useMe().data?.memberships.find((m) => m.id === wsId)?.role;
  const canSave = role === "owner" || role === "admin" || role === "member";
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(() => ({
    id: readSavedRun(runId),
    name: undefined as string | undefined,
  }));
  const saveKey = useSaveKey();
  const link = useRef<HTMLAnchorElement>(null);
  const workflow = useWorkflow(wsId, saved.id ?? "", saved.id !== null);
  // A saved workflow that was deleted since can be saved again.
  const gone =
    isApiError(workflow.error) && workflow.error.problem.status === 404;
  const savedId = gone ? null : saved.id;

  // The button that opened the dialog is gone after a save: move to the link.
  useEffect(() => {
    if (saved.name && document.activeElement === document.body) {
      link.current?.focus();
    }
  }, [saved.name]);

  function onSaved(created: Workflow) {
    saveKey.forget();
    writeSavedRun(runId, created.id);
    setSaved({ id: created.id, name: created.name });
    setOpen(false);
  }

  if (!canSave && !savedId) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {/* Always there so the confirmation is announced; takes no room while empty. */}
      <p
        role="status"
        className={savedId ? "min-w-0 wrap-anywhere" : "sr-only"}
      >
        {savedId && (
          <>
            {t("saved")} <bdi>{saved.name ?? workflow.data?.name}</bdi>
          </>
        )}
      </p>
      {savedId ? (
        <WorkflowLink id={savedId} ref={link} />
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t("action")}
        </Button>
      )}
      {canSave && (
        <SaveDialog
          open={open}
          onOpenChange={setOpen}
          wsId={wsId}
          draftId={draftId}
          runId={runId}
          onSaved={onSaved}
          saveKey={saveKey}
        />
      )}
    </div>
  );
}
