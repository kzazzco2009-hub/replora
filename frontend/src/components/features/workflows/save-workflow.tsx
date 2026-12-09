"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCreateWorkflow, workflowError } from "@/lib/api/workflows";
import { workflowPath } from "@/lib/routes";

/** The key was used for another save; the next press takes a new one. */
const KEY_MISMATCH = "errors.problem.IDEMPOTENCY_KEY_MISMATCH";

/** `WorkflowCreate.name` in the contract: 1 to 100 characters. */
const NAME_MAX = 100;

function SaveForm({ wsId, draftId }: { wsId: string; draftId: string }) {
  const t = useTranslations("saveWorkflow");
  const message = useTranslations();
  const locale = useLocale();
  const [name, setName] = useState("");
  const create = useCreateWorkflow(wsId);
  const sending = useRef(false);
  const attempt = useRef<{ save: string; key: string } | null>(null);
  const trimmed = name.trim();

  if (create.isSuccess) {
    return (
      <>
        <p role="status">
          {t("saved")} <bdi>{create.data.name}</bdi>
        </p>
        <Link
          href={workflowPath(locale, create.data.id)}
          className="inline-flex min-h-11 min-w-11 items-center self-start rounded-control border border-line px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          {t("openWorkflow")}
        </Link>
      </>
    );
  }

  const failure = create.isError ? workflowError(create.error) : undefined;
  const nameError = failure?.fields.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || sending.current) return;
    sending.current = true;
    // Same name and draft: a retry of the same save, so it keeps its key.
    const save = JSON.stringify([draftId, trimmed]);
    if (attempt.current?.save !== save) {
      attempt.current = { save, key: crypto.randomUUID() };
    }
    create.mutate(
      { name: trimmed, draftId, idempotencyKey: attempt.current.key },
      {
        onError: (error) => {
          if (workflowError(error).messageKey === KEY_MISMATCH) {
            attempt.current = null;
          }
        },
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <Input
        label={t("name")}
        value={name}
        maxLength={NAME_MAX}
        required
        autoFocus
        error={
          nameError
            ? message(
                nameError.messageKey,
                nameError.params as Record<string, string | number>,
              )
            : undefined
        }
        onChange={(event) => setName(event.currentTarget.value)}
      />
      {failure && (
        <FormAlert
          title={
            failure.messageKey === KEY_MISMATCH
              ? t("keyMismatch")
              : message(failure.messageKey)
          }
        />
      )}
      <Button
        type="submit"
        disabled={!trimmed || create.isPending}
        aria-busy={create.isPending}
        className="self-start"
      >
        {create.isPending ? t("saving") : t("save")}
      </Button>
    </form>
  );
}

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
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description")}
        closeLabel={t("close")}
      >
        <SaveForm wsId={wsId} draftId={draftId} />
      </Dialog>
    </>
  );
}
