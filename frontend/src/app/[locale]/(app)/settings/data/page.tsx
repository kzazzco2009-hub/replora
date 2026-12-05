"use client";

import { Download, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { mapProblem } from "@/lib/api/error-messages";
import { useExportStatus, useStartExport } from "@/lib/api/export";
import { isApiError } from "@/lib/api/problem";
import { isSafeDownloadUrl } from "@/lib/safe-download-url";

const included = ["profile", "memberships", "personal"] as const;

export default function YourDataPage() {
  const t = useTranslations("dataExport");
  const tAll = useTranslations();
  const start = useStartExport();
  const status = useExportStatus(start.data);

  const failure = [start.error, status.error].find((e) => e !== null);
  const problem = isApiError(failure) ? mapProblem(failure.problem) : null;
  const errorKey = failure
    ? (problem?.messageKey ?? "errors.generic")
    : status.data?.status === "failed"
      ? "dataExport.failed"
      : status.data?.status === "ready" &&
          !(status.data.url && isSafeDownloadUrl(status.data.url))
        ? "errors.generic"
        : null;
  const preparing =
    start.isPending ||
    (start.isSuccess && !failure && status.data?.status !== "ready");
  const url =
    status.data?.status === "ready" && !errorKey ? status.data.url : null;

  return (
    <div className="grid justify-items-start gap-4 [max-inline-size:36rem]">
      <h1 className="text-xl font-semibold">{t("heading")}</h1>
      <p>{t("intro")}</p>
      <section className="grid gap-2">
        <h2 className="font-semibold">{t("includesHeading")}</h2>
        <ul className="list-disc ps-5">
          {included.map((key) => (
            <li key={key}>{t(`includes.${key}`)}</li>
          ))}
        </ul>
        <p>{t("excluded")}</p>
        <p>{t("retention")}</p>
      </section>
      {errorKey && (
        <FormAlert
          title={tAll(errorKey)}
          correlationId={problem?.correlationId ?? undefined}
          correlationIdLabel={tAll("errorView.reference")}
        />
      )}
      <p role="status" className="flex items-center gap-2">
        {preparing && (
          <Loader2
            aria-hidden="true"
            size={16}
            strokeWidth={1.75}
            className="animate-spin motion-reduce:animate-none"
          />
        )}
        {preparing ? t("preparing") : url ? t("ready") : null}
      </p>
      {url ? (
        <a
          href={url}
          rel="noopener"
          download
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-petrol px-4 text-sm font-medium text-petrol-contrast hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          <Download aria-hidden="true" size={18} />
          {t("download")}
        </a>
      ) : null}
      <Button
        variant={url ? "secondary" : "primary"}
        disabled={preparing}
        aria-busy={preparing}
        onClick={() => start.mutate()}
      >
        {t(url || errorKey ? "again" : "start")}
      </Button>
    </div>
  );
}
