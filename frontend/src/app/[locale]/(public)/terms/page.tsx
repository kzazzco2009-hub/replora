import { useLocale, useTranslations } from "next-intl";
import { LegalSection } from "@/components/features/legal/legal-section";
import { LegalVersion } from "@/components/features/legal/legal-version";
import { legalDocument } from "@/lib/legal";

/** P17.8: bilingual terms of use. */
export default function TermsPage() {
  const t = useTranslations("terms");
  const { version, effective, sections } = legalDocument("terms", useLocale());

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{t("title")}</h1>
        <LegalVersion version={version} effective={effective} />
      </header>
      {sections.map((section) => (
        <LegalSection key={section.title} {...section} />
      ))}
    </article>
  );
}
