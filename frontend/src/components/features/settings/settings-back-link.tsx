"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";

/** On every settings sub-page: the way back to Settings (P11 C-11). Not on Settings itself. */
export function SettingsBackLink() {
  const t = useTranslations("settings");
  if (usePathname() === "/settings") return null;
  return (
    <Link
      href="/settings"
      className="mb-4 inline-flex items-center gap-2 text-sm underline [min-block-size:44px] [min-inline-size:44px] focus-visible:outline-2 focus-visible:outline-focus-ring"
    >
      <ArrowLeft aria-hidden="true" size={16} className="rtl:rotate-180" />
      {t("backToSettings")}
    </Link>
  );
}
