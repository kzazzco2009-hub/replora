"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import { Segmented, SegmentedOption } from "@/components/ui/segmented";

const LOCALES = ["ar", "en"] as const;

export function LocaleSwitch() {
  const t = useTranslations("localeSwitch");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Segmented label={t("groupLabel")}>
      {LOCALES.map((target) => (
        <SegmentedOption
          key={target}
          lang={target}
          selected={locale === target}
          onClick={() => router.replace(pathname, { locale: target })}
        >
          {t(target)}
        </SegmentedOption>
      ))}
    </Segmented>
  );
}
