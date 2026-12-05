"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export default function HomeLoading() {
  const t = useTranslations();
  const lists = [
    { title: "home.recentRuns", label: "runHistory.loading" },
    { title: "workflowList.caption", label: "workflowList.loading" },
  ] as const;

  return (
    <div className="grid gap-5">
      <h1 className="text-xl font-semibold">{t("home.title")}</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        {lists.map(({ title, label }) => (
          <section
            key={title}
            className="grid content-start gap-3 rounded-control border border-line p-4"
          >
            <h2 className="text-lg font-semibold">{t(title)}</h2>
            <Skeleton variant="text" aria-label={t(label)} />
          </section>
        ))}
      </div>
    </div>
  );
}
