"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  SaveDialog,
  WorkflowLink,
  useSaveKey,
} from "@/components/features/workflows/save-workflow";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/api/use-me";
import { useRunWorkflow, type Workflow } from "@/lib/api/workflows";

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
  const [created, setCreated] = useState<Workflow>();
  const saveKey = useSaveKey();
  const link = useRef<HTMLAnchorElement>(null);
  const lookup = useRunWorkflow(wsId, runId);
  const saved = created ?? lookup.data;

  // The button that opened the dialog is gone after a save: move to the link, from
  // nowhere or from the closing dialog, but not from where the user has moved on to.
  useEffect(() => {
    const at = document.activeElement;
    if (created && (at === document.body || at?.closest('[role="dialog"]'))) {
      link.current?.focus();
    }
  }, [created]);

  function onSaved(workflow: Workflow) {
    saveKey.forget();
    setCreated(workflow);
    setOpen(false);
  }

  if (!canSave && !saved) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {/* Always there so the confirmation is announced; takes no room while empty. */}
      <p role="status" className={saved ? "min-w-0 wrap-anywhere" : "sr-only"}>
        {saved && (
          <>
            {t("saved")} <bdi>{saved.name}</bdi>
          </>
        )}
      </p>
      {saved ? (
        <WorkflowLink id={saved.id} ref={link} />
      ) : (
        // Held until the lookup answers, so a saved run is not saved twice.
        <Button
          variant="secondary"
          disabled={lookup.isPending}
          onClick={() => setOpen(true)}
        >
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
