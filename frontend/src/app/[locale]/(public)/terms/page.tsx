import { useTranslations } from "next-intl";
import { DraftNotice } from "@/components/features/legal/draft-notice";
import { LegalSection } from "@/components/features/legal/legal-section";
import { operatorFacts } from "@/lib/legal/operator-facts";

/** P17.8: bilingual terms of use. */
export default function TermsPage() {
  const t = useTranslations("terms");
  const facts = operatorFacts();

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{t("title")}</h1>
        <DraftNotice>{t("draftNotice")}</DraftNotice>
      </header>
      <LegalSection
        title={t("acceptance.title")}
        paragraphs={[t("acceptance.p1", facts)]}
      />
      <LegalSection
        title={t("theService.title")}
        paragraphs={[t("theService.p1"), t("theService.p2")]}
      />
      <LegalSection
        title={t("accountsAndSecurity.title")}
        paragraphs={[t("accountsAndSecurity.p1"), t("accountsAndSecurity.p2")]}
      />
      <LegalSection
        title={t("acceptableUse.title")}
        paragraphs={[t("acceptableUse.p1"), t("acceptableUse.p2")]}
      />
      <LegalSection
        title={t("yourContent.title")}
        paragraphs={[t("yourContent.p1")]}
      />
      <LegalSection
        title={t("availabilityAndChanges.title")}
        paragraphs={[t("availabilityAndChanges.p1")]}
      />
      <LegalSection
        title={t("governingLaw.title")}
        paragraphs={[t("governingLaw.p1")]}
      />
      <LegalSection
        title={t("contact.title")}
        paragraphs={[t("contact.p1", facts)]}
      />
    </article>
  );
}
