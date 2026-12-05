"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { FormAlert } from "@/components/features/auth/form-alert";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/routing";
import { mapProblem } from "@/lib/api/error-messages";
import { useCreateSampleFiles } from "@/lib/api/files";
import { isApiError } from "@/lib/api/problem";

const DISMISSED_KEY = "replora:onboarding-dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(dismissed: boolean): void {
  try {
    if (dismissed) localStorage.setItem(DISMISSED_KEY, "1");
    else localStorage.removeItem(DISMISSED_KEY);
  } catch {
    // Private window or blocked storage: the choice just won't survive a reload.
  }
}

function noopSubscribe() {
  return () => {};
}

/**
 * False on the server and on the client's first (hydration) render, so the
 * localStorage-backed `dismissed` state below never causes a hydration
 * mismatch; true once mounted, matching theme-toggle.tsx's pattern.
 */
function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

export interface OnboardingCardProps {
  wsId: string;
  /** Home's own recent-runs query result decides this; no extra request here. */
  show: boolean;
}

/** P10.9: "Try it with sample files", dismissible and reopenable from Home. */
export function OnboardingCard({ wsId, show }: OnboardingCardProps) {
  const t = useTranslations();
  const router = useRouter();
  const mounted = useMounted();
  const [dismissed, setDismissed] = useState(() => readDismissed());

  const mutation = useCreateSampleFiles(wsId);

  if (!show) return null;

  if (mounted && dismissed) {
    return (
      <Button
        variant="secondary"
        className="self-start motion-reduce:transition-none"
        onClick={() => {
          writeDismissed(false);
          setDismissed(false);
        }}
      >
        {t("onboarding.takeTheTour")}
      </Button>
    );
  }

  const apiError = isApiError(mutation.error) ? mutation.error : null;
  const alert = apiError ? mapProblem(apiError.problem) : null;

  return (
    <section
      aria-labelledby="onboarding-heading"
      className="grid gap-3 rounded-control border border-line p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="onboarding-heading" className="text-lg font-semibold text-ink">
          {t("onboarding.heading")}
        </h2>
        <button
          type="button"
          aria-label={t("onboarding.dismiss")}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          onClick={() => {
            writeDismissed(true);
            setDismissed(true);
          }}
        >
          <X aria-hidden="true" size={18} strokeWidth={1.75} />
        </button>
      </div>
      <p className="text-sm text-ink-muted">{t("onboarding.body")}</p>
      {alert ? (
        <FormAlert
          title={t(alert.messageKey)}
          correlationId={alert.correlationId ?? undefined}
          correlationIdLabel={t("errorView.reference")}
        />
      ) : null}
      <Button
        className="self-start motion-reduce:transition-none"
        disabled={mutation.isPending}
        aria-busy={mutation.isPending}
        onClick={() =>
          mutation.mutate(undefined, {
            onSuccess: (files) => {
              const ids = files.map((file) => file.id).join(",");
              router.push(`/new-run?sampleFileIds=${encodeURIComponent(ids)}`);
            },
          })
        }
      >
        {mutation.isPending ? t("onboarding.creating") : t("onboarding.tryIt")}
      </Button>
    </section>
  );
}
