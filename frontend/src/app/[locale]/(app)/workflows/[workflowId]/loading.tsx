"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/** Same layout as the loaded page: title, facts, then the version list. */
export default function WorkflowDetailLoading() {
  const t = useTranslations("workflowDetail");
  return (
    <div className="flex flex-col gap-6">
      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="rounded-control bg-line [block-size:28px] [inline-size:min(100%,18rem)]" />
        <div className="rounded-control bg-line [block-size:16px] [inline-size:min(100%,12rem)]" />
      </div>
      <Skeleton
        variant="table-rows"
        count={3}
        columns={1}
        aria-label={t("loading")}
      />
    </div>
  );
}
