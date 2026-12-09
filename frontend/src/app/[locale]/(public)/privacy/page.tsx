import { useTranslations } from "next-intl";
import { DraftNotice } from "@/components/features/legal/draft-notice";
import { LegalSection } from "@/components/features/legal/legal-section";
import { operatorFacts } from "@/lib/legal/operator-facts";

/** P17.8, D14: bilingual privacy policy (Egypt PDPL). */
export default function PrivacyPage() {
  const t = useTranslations("privacy");
  const facts = operatorFacts();

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{t("title")}</h1>
        <DraftNotice>{t("draftNotice")}</DraftNotice>
        <p className="text-sm text-ink-muted">{t("intro.p1", facts)}</p>
      </header>
      <LegalSection
        title={t("dataWeCollect.title")}
        paragraphs={[t("dataWeCollect.p1"), t("dataWeCollect.p2")]}
      />
      <LegalSection
        title={t("howWeUseIt.title")}
        paragraphs={[t("howWeUseIt.p1")]}
      />
      <LegalSection
        title={t("aiProcessing.title")}
        paragraphs={[
          t("aiProcessing.p1"),
          t("aiProcessing.p2"),
          t("aiProcessing.p3"),
          t("aiProcessing.p4"),
          t("aiProcessing.p5"),
          t("aiProcessing.p6"),
        ]}
      />
      <LegalSection
        title={t("processors.title")}
        paragraphs={[
          t("processors.p1"),
          t("processors.p2"),
          t("processors.p3"),
        ]}
      />
      <LegalSection
        title={t("retentionAndDeletion.title")}
        paragraphs={[
          t("retentionAndDeletion.p1"),
          t("retentionAndDeletion.p2"),
          t("retentionAndDeletion.p3"),
        ]}
      />
      <LegalSection
        title={t("yourRights.title")}
        paragraphs={[t("yourRights.p1"), t("yourRights.p2")]}
      />
      <LegalSection
        title={t("security.title")}
        paragraphs={[t("security.p1")]}
      />
      <LegalSection
        title={t("cookies.title")}
        paragraphs={[t("cookies.p1"), t("cookies.p2")]}
      />
      <LegalSection
        title={t("contact.title")}
        paragraphs={[t("contact.p1", facts)]}
      />
    </article>
  );
}
