"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

/** The page title stays put while the account and the run load, and after an error. */
export function ResultsFrame({
  action,
  children,
}: {
  action?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("results");
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* As tall as the button that can join it later, so the title does not move. */}
        <div className="flex min-h-11 items-center">
          <h1 className="text-xl font-semibold">{t("heading")}</h1>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
