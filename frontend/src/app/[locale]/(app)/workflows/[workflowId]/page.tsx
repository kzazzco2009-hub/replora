"use client";

import { useTranslations } from "next-intl";

/** Placeholder so the list links resolve; the detail and version history come in PR 3. */
export default function WorkflowDetailPage() {
  const t = useTranslations("workflowDetail");
  return <h1 className="text-xl font-semibold">{t("heading")}</h1>;
}
