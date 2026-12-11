"use client";

import { useTranslations } from "next-intl";
import { HomeSkeleton } from "@/components/features/home/home-skeleton";

export default function HomeLoading() {
  const t = useTranslations("home");

  return (
    <div className="grid gap-5">
      <div className="flex items-center [min-block-size:44px]">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
      </div>
      <HomeSkeleton />
    </div>
  );
}
