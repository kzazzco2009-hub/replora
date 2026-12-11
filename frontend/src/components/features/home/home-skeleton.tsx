"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Home's body before the runs are known. No headings: whether the onboarding card leads the page
 * is not decided yet, and nothing already on screen may move when it is.
 */
export function HomeSkeleton() {
  const t = useTranslations();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(["runHistory.loading", "workflowList.loading"] as const).map(
        (label) => (
          <div key={label} className="rounded-control border border-line p-4">
            <Skeleton variant="text" aria-label={t(label)} />
          </div>
        ),
      )}
    </div>
  );
}
