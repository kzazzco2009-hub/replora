"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api/problem";
import { useCreateWorkflow, workflowError } from "@/lib/api/workflows";
import { useSaveKey, WorkflowLink, type SaveTarget } from "./save-workflow";

/** The key was used for another save; the next press takes a new one. */
const KEY_MISMATCH = "errors.problem.IDEMPOTENCY_KEY_MISMATCH";
const NOT_FOUND = "errors.problem.NOT_FOUND";

/** `WorkflowCreate.name` in the contract: 1 to 100 characters. */
const NAME_MAX = 100;

function SaveForm({ wsId, draftId, runId, onSaved, saveKey }: SaveTarget) {
  const t = useTranslations("saveWorkflow");
  const message = useTranslations();
  const [name, setName] = useState("");
  const create = useCreateWorkflow(wsId, onSaved);
  const sending = useRef(false);
  const ownKey = useSaveKey();
  const key = saveKey ?? ownKey;
  const trimmed = name.trim();

  if (create.isSuccess) {
    return (
      <>
        <p role="status">
          {t("saved")} <bdi>{create.data.name}</bdi>
        </p>
        <WorkflowLink id={create.data.id} />
      </>
    );
  }

  const failure = create.isError ? workflowError(create.error) : undefined;
  const nameError = failure?.fields.name;

  function failureTitle(messageKey: string) {
    if (messageKey === KEY_MISMATCH) return t("keyMismatch");
    if (messageKey === NOT_FOUND && runId) return t("runGone");
    if (!isApiError(create.error)) return message("errors.network");
    return message(messageKey);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || sending.current) return;
    sending.current = true;
    // Same name, draft and run: a retry of the same save, so it keeps its key.
    const idempotencyKey = key.of(JSON.stringify([draftId, runId, trimmed]));
    create.mutate(
      { name: trimmed, draftId, runId, idempotencyKey },
      {
        onError: (error) => {
          if (workflowError(error).messageKey === KEY_MISMATCH) {
            key.forget();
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
        data-autofocus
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
      {failure && <FormAlert title={failureTitle(failure.messageKey)} />}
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

export function SaveDialog({
  open,
  onOpenChange,
  ...target
}: SaveTarget & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("saveWorkflow");
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("description")}
      closeLabel={t("close")}
    >
      <SaveForm {...target} />
    </Dialog>
  );
}
