"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export default function ResultsLoading() {
  const t = useTranslations();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">{t("results.heading")}</h1>
      <Skeleton variant="card" aria-label={t("results.loading")} />
    </div>
  );
}
