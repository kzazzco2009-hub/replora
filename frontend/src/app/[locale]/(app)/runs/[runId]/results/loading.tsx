"use client";

import { useTranslations } from "next-intl";
import { ResultsFrame } from "@/components/features/results/results-frame";
import { Skeleton } from "@/components/ui/skeleton";

export default function ResultsLoading() {
  const t = useTranslations();

  return (
    <ResultsFrame>
      <Skeleton variant="card" aria-label={t("results.loading")} />
    </ResultsFrame>
  );
}
