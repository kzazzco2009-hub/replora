"use client";

import { AlertTriangle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  reviewOptions,
  runErrorMessages,
  useOperations,
  type Run,
  type RunIssue,
} from "@/lib/api/runs";
import { useFormatters } from "@/lib/use-formatters";
import { operationTitleKey } from "./operation-labels";
import { moveAlongRail } from "./rail-keys";
import { StepDetail, type Station } from "./step-detail";

export function orderedNodes({ nodes, edges }: Run["definition"]) {
  const remaining = new Map(nodes.map((node) => [node.id, node]));
  const ordered: typeof nodes = [];
  while (remaining.size) {
    const next = [...remaining.values()].find(
      (node) =>
        !edges.some(
          (edge) =>
            edge.target.node_id === node.id &&
            remaining.has(edge.source.node_id),
        ),
    );
    if (!next) return [...ordered, ...remaining.values()];
    ordered.push(next);
    remaining.delete(next.id);
  }
  return ordered;
}

/** A node's warnings and the run's review issues that name it; a review issue replaces the warning with the same code (it carries the options). */
function nodeIssues(run: Run, nodeId: string) {
  const review = run.review_issues.filter((issue) => issue.node_id === nodeId);
  const reviewed = new Set(review.map((issue) => issue.code));
  const warnings = (
    run.nodes.find((entry) => entry.node_id === nodeId)?.warnings ?? []
  ).filter((warning) => !reviewed.has(warning.code));
  return { warnings, review };
}

/** A step's issues as lists, on its station and again in its detail. */
function StationIssues({ run, nodeId }: { run: Run; nodeId: string }) {
  const t = useTranslations("runReview");
  const { warnings, review } = nodeIssues(run, nodeId);
  return (
    <>
      <IssueList title={t("warnings")} issues={warnings} />
      <IssueList title={t("nodeReviewIssues")} issues={review} />
    </>
  );
}

/** An issue's params, plus `<name>Text` for each number and list, ready to read. */
export function useIssueParams() {
  const locale = useLocale();
  const { formatNumber } = useFormatters();
  const asText = (value: unknown) =>
    typeof value === "number" ? formatNumber(value) : String(value);
  return (params?: RunIssue["params"]) => {
    const texts = Object.entries(params ?? {}).flatMap(([name, value]) => {
      if (typeof value === "number") return [[`${name}Text`, asText(value)]];
      if (!Array.isArray(value)) return [];
      // Each listed value is isolated, so it keeps its direction in Arabic text.
      const items = value.map((item) => `\u2068${asText(item)}\u2069`);
      return [[`${name}Text`, new Intl.ListFormat(locale).format(items)]];
    });
    return { ...params, ...Object.fromEntries(texts) } as Record<
      string,
      string | number
    >;
  };
}

export function IssueMessage({ issue }: { issue: RunIssue }) {
  const t = useTranslations();
  const issueParams = useIssueParams();
  const key = [
    `errors.validation.${issue.code}`,
    `errors.operation.${issue.code}`,
    `errors.run.${issue.code}`,
  ].find((candidate) => t.has(candidate));
  return key ? t(key, issueParams(issue.params)) : t("runReview.genericIssue");
}

export function IssueList({
  title,
  issues,
}: {
  title: string;
  issues: RunIssue[];
}) {
  if (!issues.length) return null;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-medium">{title}</h3>
      <ul className="list-disc ps-5">
        {issues.map((issue, index) => (
          <li key={index}>
            <IssueMessage issue={issue} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RunPlan({ run }: { run: Run }) {
  const t = useTranslations();
  const operations = useOperations();
  const baseId = useId();
  const nodes = orderedNodes(run.definition);
  // The rail is one Tab stop: the station last focused, or the first.
  const [focused, setFocused] = useState<string>();
  const tabStop = nodes.some((node) => node.id === focused)
    ? focused
    : nodes[0]?.id;
  // The station stays chosen while its panel slides out.
  const [detail, setDetail] = useState({ id: "", open: false });
  const opener = useRef<HTMLButtonElement>(null);

  if (nodes.length && operations.isPending) {
    return <Skeleton variant="card" aria-label={t("runReview.loadingPlan")} />;
  }
  if (nodes.length && operations.isError) {
    return (
      <ErrorState
        title={t(runErrorMessages(operations.error)[0].messageKey)}
        action={
          <Button variant="secondary" onClick={() => void operations.refetch()}>
            {t("runReview.retry")}
          </Button>
        }
      />
    );
  }

  const stations: Station[] = nodes.map((node) => {
    const operation = operations.data?.find(
      (entry) =>
        entry.id === node.operation.id &&
        entry.version === node.operation.version,
    );
    const titleKey = operationTitleKey(node.operation.id);
    return {
      id: node.id,
      operation,
      title:
        titleKey && operation?.title_key === titleKey && t.has(titleKey)
          ? t(titleKey)
          : t("runReview.unknownOperation"),
      // The file a read step takes is the label of the input that targets it, on a draft's
      // run only: a saved version keeps the labels of the files it was planned with.
      fileName:
        run.definition.workflow_version == null
          ? run.definition.inputs.find((input) =>
              input.targets.some((target) => target.node_id === node.id),
            )?.label
          : undefined,
    };
  });
  const chosen = stations.findIndex((station) => station.id === detail.id);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-semibold">{t("runReview.pipeline")}</h2>
      {stations.length > 1 && (
        <p
          id={`${baseId}-hint`}
          className="hidden text-sm text-ink-muted lg:block"
        >
          {t("runReview.railHint")}
        </p>
      )}
      {stations.length === 0 ? (
        <EmptyState title={t("runReview.emptyPlan")} headingLevel="h3" />
      ) : (
        <ol
          aria-label={t("runReview.pipeline")}
          aria-describedby={stations.length > 1 ? `${baseId}-hint` : undefined}
          onKeyDown={moveAlongRail}
          className="m-0 flex list-none flex-col gap-3 overflow-x-auto p-0 lg:flex-row"
        >
          {stations.map((station, index) => {
            const { warnings, review } = nodeIssues(run, station.id);
            const count = warnings.length + review.length;
            const fileId = `${baseId}-${index}-file`;
            const countId = `${baseId}-${index}-count`;
            return (
              <li
                key={station.id}
                className="flex min-w-0 flex-col gap-3 border-s-2 border-line ps-3 lg:w-64 lg:shrink-0 lg:border-s-0 lg:border-t-2 lg:ps-0 lg:pt-3"
              >
                <article className="flex h-full flex-col gap-3 rounded-panel border border-line p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-medium">
                      <button
                        type="button"
                        data-station
                        tabIndex={station.id === tabStop ? 0 : -1}
                        onFocus={() => setFocused(station.id)}
                        aria-haspopup="dialog"
                        aria-describedby={`${fileId} ${countId}`}
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setDetail({ id: station.id, open: true });
                        }}
                        className="min-h-11 min-w-11 rounded-control text-start text-petrol underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                      >
                        {station.title}
                      </button>
                    </h3>
                    {count > 0 && (
                      <span
                        id={countId}
                        className="inline-flex shrink-0 items-center gap-1 text-sm font-medium"
                      >
                        <AlertTriangle aria-hidden="true" size={16} />
                        {t("runReview.nodeIssues", { count })}
                      </span>
                    )}
                  </div>
                  {station.fileName && (
                    <p
                      id={fileId}
                      className="text-sm text-ink-muted wrap-anywhere"
                    >
                      <bdi>{station.fileName}</bdi>
                    </p>
                  )}
                  <StationIssues run={run} nodeId={station.id} />
                </article>
              </li>
            );
          })}
        </ol>
      )}
      <StepDetail
        station={stations[chosen]}
        position={chosen + 1}
        total={stations.length}
        open={detail.open}
        onClose={() => setDetail((current) => ({ ...current, open: false }))}
        returnFocus={() => opener.current?.focus()}
      >
        <StationIssues run={run} nodeId={detail.id} />
      </StepDetail>
      <IssueList
        title={t("runReview.issues")}
        issues={run.review_issues.filter(
          (issue) =>
            !nodes.some((node) => node.id === issue.node_id) &&
            !(run.state === "NEEDS_REVIEW" && reviewOptions(issue)),
        )}
      />
    </section>
  );
}
