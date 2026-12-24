"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { untilOpened } from "@/components/ui/lazy-overlays";
import type { Workflow } from "@/lib/api/workflows";
import { workflowPath } from "@/lib/routes";

/** The Idempotency-Key of the save last sent: the same save keeps it. */
export function useSaveKey() {
  const last = useRef<{ save: string; key: string } | null>(null);
  return {
    of(save: string) {
      if (last.current?.save !== save) {
        last.current = { save, key: crypto.randomUUID() };
      }
      return last.current.key;
    },
    forget() {
      last.current = null;
    },
  };
}

export interface SaveTarget {
  wsId: string;
  draftId: string;
  /** Saves the definition this run used instead of the draft's current one. */
  runId?: string;
  onSaved?: (workflow: Workflow) => void;
  /** Given by a caller that keeps the key after the dialog closes. */
  saveKey?: ReturnType<typeof useSaveKey>;
}

export function WorkflowLink({
  id,
  ref,
}: {
  id: string;
  ref?: RefObject<HTMLAnchorElement | null>;
}) {
  const t = useTranslations("saveWorkflow");
  const locale = useLocale();
  return (
    <Link
      ref={ref}
      href={workflowPath(locale, id)}
      className="inline-flex min-h-11 min-w-11 items-center self-start rounded-control border border-line px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
    >
      {t("openWorkflow")}
    </Link>
  );
}

/** The dialog and its form load together, so the name field is there to take the focus. */
export const SaveDialog = untilOpened(() =>
  import("./save-dialog").then((module) => module.SaveDialog),
);

/** "Save as workflow" for the draft on the plan step, before it becomes a run. */
export function SaveWorkflow({
  wsId,
  draftId,
}: {
  wsId: string;
  draftId: string;
}) {
  const t = useTranslations("saveWorkflow");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("action")}
      </Button>
      <SaveDialog
        open={open}
        onOpenChange={setOpen}
        wsId={wsId}
        draftId={draftId}
      />
    </>
  );
}
