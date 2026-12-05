"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export default function MembersLoading() {
  const t = useTranslations("members");
  return <Skeleton variant="card" aria-label={t("loading")} />;
}
