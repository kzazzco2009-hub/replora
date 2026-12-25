"use client";

import { AlertTriangle, ChevronLeft, ChevronRight, ZoomIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { LazyDialog as Dialog } from "@/components/ui/lazy-overlays";
import { Skeleton } from "@/components/ui/skeleton";
import type { RunIssue } from "@/lib/api/runs";
import {
  useScan,
  useScanImage,
  type Scan,
  type ScanPage,
} from "@/lib/api/scan";

type RunLocation = { wsId: string; runId: string };

export function isScanIssue(issue: RunIssue) {
  return issue.code.startsWith("OCR_");
}

/** The first page a warning names, or page 1. */
function firstPage(issues: RunIssue[]) {
  const named = issues.flatMap((issue) =>
    Array.isArray(issue.params?.pages) ? (issue.params.pages as number[]) : [],
  );
  return named.length ? Math.min(...named) : 1;
}

/** P16.4: what was read from a scan, beside the page it was read from (ocr_review_design.md). */
export function ScanReview({
  issues,
  ...location
}: RunLocation & { issues: RunIssue[] }) {
  const t = useTranslations("scanReview");
  const id = useId();
  const query = useScan(location);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="font-semibold">
        {t("heading")}
      </h2>
      {query.data ? (
        <ScanPages {...location} scan={query.data} start={firstPage(issues)} />
      ) : query.isPending ? (
        <Skeleton variant="card" aria-label={t("loading")} />
      ) : (
        <ErrorState
          title={t("textFailed")}
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              {t("retry")}
            </Button>
          }
        />
      )}
    </section>
  );
}

function ScanPages({
  scan,
  start,
  ...location
}: RunLocation & { scan: Scan; start: number }) {
  const t = useTranslations("scanReview");
  const total = scan.pages.length;
  const [number, setNumber] = useState(start);
  const page = scan.pages[number - 1];
  return (
    <>
      <p className="max-w-prose text-sm text-ink-muted">{t("intro")}</p>
      {total > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            disabled={number === 1}
            onClick={() => setNumber(number - 1)}
          >
            <ChevronLeft
              aria-hidden="true"
              size={16}
              className="rtl:rotate-180"
            />
            {t("previous")}
          </Button>
          <p aria-live="polite">{t("pageOf", { page: number, total })}</p>
          <Button
            variant="secondary"
            disabled={number === total}
            onClick={() => setNumber(number + 1)}
          >
            {t("next")}
            <ChevronRight
              aria-hidden="true"
              size={16}
              className="rtl:rotate-180"
            />
          </Button>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <PageImage key={number} {...location} page={number} total={total} />
        <PageText page={page} threshold={scan.low_confidence} />
      </div>
    </>
  );
}

function PageImage({
  page,
  total,
  ...location
}: RunLocation & { page: number; total: number }) {
  const t = useTranslations("scanReview");
  const [open, setOpen] = useState(false);
  const query = useScanImage(location, page);
  if (query.isPending) {
    return <Skeleton variant="card" aria-label={t("imageLoading")} />;
  }
  if (query.isError) {
    return (
      <ErrorState
        title={t("imageFailed")}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  }
  if (query.data === null) return <p>{t("imageGone")}</p>;
  // A `data:` URL has nothing for next/image to optimise.
  const image = (className: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={query.data!}
      alt={t("imageAlt", { page })}
      className={className}
    />
  );
  return (
    <div className="flex flex-col items-start gap-3 lg:sticky lg:top-4">
      {image("w-full rounded-panel border border-line")}
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ZoomIn aria-hidden="true" size={16} />
        {t("enlarge")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("pageOf", { page, total })}
        closeLabel={t("close")}
        wide
      >
        <div
          role="group"
          aria-label={t("imageAlt", { page })}
          tabIndex={0}
          className="overflow-auto focus-visible:outline-2 focus-visible:outline-focus-ring"
        >
          {image("max-w-none")}
        </div>
      </Dialog>
    </div>
  );
}

function PageText({ page, threshold }: { page: ScanPage; threshold: number }) {
  const t = useTranslations("scanReview");
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-medium">
        {t("textHeading")}
      </h3>
      {page.lines.length === 0 ? (
        <p>{t("noText")}</p>
      ) : (
        <ol
          aria-labelledby={id}
          className="divide-y divide-line rounded-panel border border-line"
        >
          {page.lines.map((line) => (
            <li
              key={line.line}
              dir="auto"
              className="flex flex-col gap-1 px-3 py-2"
            >
              <p className="wrap-anywhere">{line.text}</p>
              {line.confidence < threshold && (
                <p className="flex items-center gap-1 text-sm font-medium text-ink">
                  <AlertTriangle
                    aria-hidden="true"
                    size={16}
                    className="shrink-0"
                  />
                  {t("lowConfidence")}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
