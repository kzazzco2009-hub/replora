"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import { isApiError } from "@/lib/api/problem";
import {
  cancelRun,
  progressErrorKey,
  runQueryKey,
  type Run,
} from "@/lib/api/runs";
import { useCan } from "@/lib/use-can";

const terminal = {
  SUCCEEDED: "succeeded",
  PARTIAL: "partial",
  FAILED: "failed",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
} as const;

export function canCancelRun(state: Run["state"]) {
  return (
    state === "AWAITING_APPROVAL" ||
    state === "QUEUED" ||
    state === "RUNNING" ||
    state === "NEEDS_REVIEW"
  );
}

export function useCancelRun(
  wsId: string,
  runId: string,
  refresh: () => Promise<Run | undefined>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        return { run: await cancelRun(wsId, runId), conflict: false };
      } catch (error) {
        if (
          !isApiError(error) ||
          error.problem.status !== 409 ||
          error.problem.code !== "INVALID_STATE_TRANSITION"
        )
          throw error;
        const latest = await refresh();
        if (!latest) throw error;
        return { run: latest, conflict: true };
      }
    },
    onSuccess: async ({ run }) => {
      const queryKey = runQueryKey(wsId, runId);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, run);
    },
  });
}

const linkClass =
  "inline-flex min-h-11 min-w-11 items-center rounded-control px-3 font-medium text-petrol underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function RunActions({
  wsId,
  runId,
  state,
  cancel,
}: {
  wsId: string;
  runId: string;
  state: Run["state"];
  cancel: ReturnType<typeof useCancelRun>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const mayCancel = useCan("runs.cancel", wsId);
  const mayStart = useCan("runs.create", wsId);
  const cancellable = mayCancel && canCancelRun(state);
  const reviewable = state === "NEEDS_REVIEW" || state === "AWAITING_APPROVAL";
  const hasResults = state === "SUCCEEDED" || state === "PARTIAL";
  const outcome = Object.hasOwn(terminal, state)
    ? terminal[state as keyof typeof terminal]
    : undefined;
  const conflictState = cancel.data?.conflict
    ? cancel.data.run.state
    : undefined;
  const conflictMessage =
    conflictState &&
    (conflictState === "CANCEL_REQUESTED" || conflictState === "CANCELLED"
      ? t(`runProgress.states.${conflictState}`)
      : Object.hasOwn(terminal, conflictState)
        ? t("runProgress.alreadyFinished")
        : t("errors.problem.INVALID_STATE_TRANSITION"));
  if (
    !outcome &&
    !conflictMessage &&
    !cancel.isError &&
    !cancel.isPending &&
    !reviewable &&
    !cancellable
  )
    return null;

  return (
    <section className="space-y-3 border-t border-line pt-4">
      {conflictMessage && <p role="alert">{conflictMessage}</p>}
      {cancel.isError && (
        <p role="alert">{t(progressErrorKey(cancel.error))}</p>
      )}
      {outcome && (
        <>
          <p>{t(`runProgress.outcome.${outcome}`)}</p>
          <div className="flex flex-wrap gap-2">
            {hasResults && (
              <Link
                className={buttonClasses("primary")}
                href={`/${locale}/runs/${encodeURIComponent(runId)}/results`}
              >
                {t("runProgress.viewResults")}
              </Link>
            )}
            {mayStart && (
              <Link
                className={hasResults ? linkClass : buttonClasses("primary")}
                href={`/${locale}/new-run`}
              >
                {t("nav.newRun")}
              </Link>
            )}
          </div>
        </>
      )}
      {reviewable && (
        <Link
          className={buttonClasses("primary")}
          href={`/${locale}/runs/${encodeURIComponent(runId)}/review`}
        >
          {t("runReview.heading")}
        </Link>
      )}
      {(cancellable || cancel.isPending) && (
        <Button
          variant="secondary"
          disabled={cancel.isPending}
          onClick={() => setOpen(true)}
        >
          {t("runProgress.cancel")}
        </Button>
      )}
      <Dialog
        open={open && cancellable}
        onOpenChange={setOpen}
        title={t("runProgress.confirmCancel")}
        closeLabel={t("runReview.close")}
      >
        <Button
          variant="secondary"
          disabled={cancel.isPending}
          onClick={() => {
            setOpen(false);
            cancel.mutate();
          }}
        >
          {t("runProgress.cancel")}
        </Button>
      </Dialog>
    </section>
  );
}
