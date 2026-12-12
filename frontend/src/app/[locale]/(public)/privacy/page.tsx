import { useLocale, useTranslations } from "next-intl";
import { DraftNotice } from "@/components/features/legal/draft-notice";
import { LegalSection } from "@/components/features/legal/legal-section";
import { LegalVersion } from "@/components/features/legal/legal-version";
import { legalDocument } from "@/lib/legal";

/** P17.8, D14: bilingual privacy policy (Egypt PDPL). */
export default function PrivacyPage() {
  const t = useTranslations("privacy");
  const { version, effective, sections } = legalDocument(
    "privacy",
    useLocale(),
  );

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{t("title")}</h1>
        <DraftNotice>{t("draftNotice")}</DraftNotice>
        <LegalVersion version={version} effective={effective} />
      </header>
      {sections.map((section) => (
        <LegalSection key={section.title} {...section} />
      ))}
    </article>
  );
}
