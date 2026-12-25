import { useLocale, useTranslations } from "next-intl";

/** "Version X, effective <date>" under a legal page's title. */
export function LegalVersion({
  version,
  effective,
}: {
  version: string;
  effective: string;
}) {
  const t = useTranslations("legal");
  // UTC: a date with no time must not shift with the reader's zone.
  const date = new Intl.DateTimeFormat(useLocale(), {
    dateStyle: "medium",
    timeZone: "UTC",
    numberingSystem: "latn",
  }).format(new Date(effective));

  return (
    <p className="text-sm text-ink-muted">{t("version", { version, date })}</p>
  );
}
