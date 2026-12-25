"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api/problem";
import {
  useDeleteWorkflow,
  useWorkflow,
  workflowError,
  type WorkflowDetail as Detail,
} from "@/lib/api/workflows";
import { workflowsPath } from "@/lib/routes";
import { useCan } from "@/lib/use-can";
import { RunAgain } from "./run-again";
import { ScheduleSection } from "./schedule-section";
import { DateTime } from "@/components/ui/date-time";

const linkClass =
  "inline-flex min-h-11 min-w-11 items-center rounded-control border border-line px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

function VersionHistory({ workflow }: { workflow: Detail }) {
  const t = useTranslations("workflowDetail");
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{t("versions")}</h2>
      <ol
        aria-label={t("versions")}
        className="m-0 flex list-none flex-col gap-2 p-0"
      >
        {workflow.versions.map((entry) => {
          const latest = entry.version === workflow.latest_version;
          return (
            <li
              key={entry.version}
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-panel border p-3 ${latest ? "border-2 border-petrol" : "border-line"}`}
            >
              <span className="font-medium">
                {t("version", { version: entry.version })}
              </span>
              {latest && (
                <span className="inline-flex items-center gap-1 text-sm font-medium">
                  <Check aria-hidden="true" size={16} />
                  {t("latest")}
                </span>
              )}
              <DateTime value={entry.created_at} className="text-sm" />
              <span className="text-sm">
                {t("planHash")}{" "}
                <bdi className="font-mono">{entry.plan_hash.slice(0, 8)}</bdi>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function DeleteDialog({
  open,
  onOpenChange,
  wsId,
  workflowId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  wsId: string;
  workflowId: string;
}) {
  const t = useTranslations("workflowDetail");
  const message = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const remove = useDeleteWorkflow(wsId);
  const sending = useRef(false);
  const failure = remove.isError ? workflowError(remove.error) : undefined;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!remove.isPending) onOpenChange(next);
      }}
      title={t("deleteTitle")}
      description={t("deleteBody")}
      closeLabel={t("close")}
    >
      {failure && (
        <p role="alert" className="text-sm">
          {message(failure.messageKey)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          disabled={remove.isPending}
          onClick={() => onOpenChange(false)}
        >
          {t("cancel")}
        </Button>
        <Button
          variant="secondary"
          className="border-missing text-missing"
          disabled={remove.isPending}
          aria-busy={remove.isPending}
          onClick={() => {
            if (sending.current) return;
            sending.current = true;
            remove.mutate(workflowId, {
              onSuccess: () => router.replace(workflowsPath(locale)),
              onSettled: () => {
                sending.current = false;
              },
            });
          }}
        >
          {remove.isPending ? t("deleting") : t("deleteConfirm")}
        </Button>
      </div>
    </Dialog>
  );
}

export function WorkflowDetail({
  wsId,
  workflowId,
}: {
  wsId: string;
  workflowId: string;
}) {
  const t = useTranslations("workflowDetail");
  const message = useTranslations();
  const locale = useLocale();
  const query = useWorkflow(wsId, workflowId);
  const [deleting, setDeleting] = useState(false);
  const mayRun = useCan("runs.create", wsId);
  const maySave = useCan("workflows.save", wsId);
  const workflow = query.data;

  if (!workflow && query.isPending) {
    return <Skeleton variant="card" aria-label={t("loading")} />;
  }
  if (!workflow) {
    const gone = isApiError(query.error) && query.error.problem.status === 404;
    return (
      <ErrorState
        title={
          gone ? t("notFound") : message(workflowError(query.error).messageKey)
        }
        action={
          gone ? (
            <Link href={workflowsPath(locale)} className={linkClass}>
              {t("backToList")}
            </Link>
          ) : (
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">
          <bdi className="whitespace-pre-wrap wrap-anywhere">
            {workflow.name}
          </bdi>
        </h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1">
            <dt className="font-medium">{t("latestVersion")}</dt>
            <dd>{workflow.latest_version}</dd>
          </div>
          <div className="flex gap-1">
            <dt className="font-medium">{t("created")}</dt>
            <dd>
              <DateTime value={workflow.created_at} />
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {mayRun && <RunAgain wsId={wsId} workflow={workflow} />}
          {maySave && (
            <Button
              variant="secondary"
              className="motion-reduce:transition-none"
              onClick={() => setDeleting(true)}
            >
              {t("delete")}
            </Button>
          )}
        </div>
      </header>
      <ScheduleSection wsId={wsId} workflow={workflow} />
      <VersionHistory workflow={workflow} />
      <DeleteDialog
        open={deleting}
        onOpenChange={setDeleting}
        wsId={wsId}
        workflowId={workflow.id}
      />
    </div>
  );
}
