"use client";

import { Clock } from "lucide-react";
import dynamic from "next/dynamic";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/status-chip";
import {
  isTabular,
  outputsPastRetention,
  resultsErrorKey,
  runCountStatuses,
  useOutputs,
} from "@/lib/api/results";
import { useRun, type Run } from "@/lib/api/runs";
import { useFormatters } from "@/lib/use-formatters";
import { DownloadOutput } from "./download-output";
import {
  comparedFiles,
  useReportLabels,
  type ComparedFiles,
} from "./report-labels";
import { ResultsFrame } from "./results-frame";
import { SaveRunWorkflow } from "./save-run-workflow";

function Loading() {
  return (
    <Skeleton
      variant="card"
      aria-label={useTranslations("results")("loading")}
    />
  );
}

const loadBrowser = () =>
  import("./results-browser").then((module) => module.ResultsBrowser);
const ResultsBrowser = dynamic(loadBrowser, { ssr: false, loading: Loading });

/** Outputs are kept for 90 days; an older run still opens but has none. */
function ExpiredOutputs() {
  const t = useTranslations("results");
  return (
    <EmptyState
      icon={Clock}
      title={t("expiredTitle")}
      description={t("expiredBody")}
    />
  );
}

function OutputFiles({
  wsId,
  runId,
  run,
}: {
  wsId: string;
  runId: string;
  run: Run;
}) {
  const t = useTranslations();
  const { formatBytes } = useFormatters();
  const query = useOutputs({ wsId, runId });
  // Fetched next to the list of files, so the preview does not wait for its code afterwards.
  useEffect(() => void loadBrowser(), []);
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <ErrorState
        title={t(resultsErrorKey(query.error))}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t("runReview.retry")}
          </Button>
        }
      />
    );
  if (query.data.length === 0)
    return outputsPastRetention(run) ? (
      <ExpiredOutputs />
    ) : (
      <EmptyState title={t("results.noFiles")} />
    );
  const previews = query.data.filter(isTabular);
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-lg font-semibold">{t("results.files")}</h2>
      <ul className="divide-y divide-line">
        {query.data.map((file) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 py-3"
            key={file.id}
          >
            <div className="min-w-0 wrap-anywhere">
              <bdi className="font-medium">{file.name}</bdi>
              <p className="text-sm text-ink-muted">
                <bdi dir="ltr">{formatBytes(file.size)}</bdi>
              </p>
            </div>
            <DownloadOutput
              location={{ wsId, runId, artifactId: file.id }}
              filename={file.name}
            />
          </li>
        ))}
      </ul>
      {previews.length > 0 && (
        <ResultsBrowser
          wsId={wsId}
          runId={runId}
          files={previews}
          compared={comparedFiles(run)}
        />
      )}
    </section>
  );
}

function StatusSummary({
  summary,
  compared,
}: {
  summary: NonNullable<Run["summary"]>;
  compared: ComparedFiles;
}) {
  const t = useTranslations("results");
  const labels = useReportLabels(compared);
  const format = useFormatter();
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{t("summary")}</h2>
      <dl className="flex flex-wrap gap-3">
        {runCountStatuses.map((status) => (
          <div key={status} className="flex items-center gap-2">
            <dt className="min-w-0 wrap-anywhere">
              <StatusChip status={status} label={labels.status(status)} />
            </dt>
            <dd>
              <bdi dir="ltr">
                {format.number(summary[status], { numberingSystem: "latn" })}
              </bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function RunResults({ wsId, runId }: { wsId: string; runId: string }) {
  const t = useTranslations();
  const run = useRun(wsId, runId);
  if (run.isPending)
    return (
      <ResultsFrame>
        <Skeleton variant="card" aria-label={t("results.loading")} />
      </ResultsFrame>
    );
  if (run.isError)
    return (
      <ResultsFrame>
        <ErrorState
          title={t(resultsErrorKey(run.error))}
          action={
            <Button variant="secondary" onClick={() => void run.refetch()}>
              {t("runReview.retry")}
            </Button>
          }
        />
      </ResultsFrame>
    );
  const ready = run.data.state === "SUCCEEDED" || run.data.state === "PARTIAL";
  // A run of a saved version is already a workflow; a replay has no draft either.
  const draftId =
    ready && run.data.definition.workflow_version == null
      ? run.data.draft_id
      : null;
  return (
    <ResultsFrame
      action={
        draftId && (
          <SaveRunWorkflow
            key={runId}
            wsId={wsId}
            runId={runId}
            draftId={draftId}
          />
        )
      }
    >
      {run.data.state === "PARTIAL" && (
        <p>{t("runProgress.outcome.partial")}</p>
      )}
      {ready ? (
        <>
          {run.data.summary && (
            <StatusSummary
              summary={run.data.summary}
              compared={comparedFiles(run.data)}
            />
          )}
          <OutputFiles wsId={wsId} runId={runId} run={run.data} />
        </>
      ) : (
        <EmptyState title={t("results.notReady")} />
      )}
    </ResultsFrame>
  );
}
