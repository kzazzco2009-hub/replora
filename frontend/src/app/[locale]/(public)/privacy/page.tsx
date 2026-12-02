import { useTranslations } from "next-intl";
import { DraftNotice } from "@/components/features/legal/draft-notice";
import { LegalSection } from "@/components/features/legal/legal-section";

/** P17.8, D14: bilingual privacy policy (Egypt PDPL + GDPR-ready practices). */
export default function PrivacyPage() {
  const t = useTranslations("privacy");

  return (
    <article className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-ink">{t("title")}</h1>
        <DraftNotice>{t("draftNotice")}</DraftNotice>
        <p className="text-sm text-ink-muted">{t("intro.p1")}</p>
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
        paragraphs={[t("aiProcessing.p1"), t("aiProcessing.p2")]}
      />
      <LegalSection
        title={t("retentionAndDeletion.title")}
        paragraphs={[
          t("retentionAndDeletion.p1"),
          t("retentionAndDeletion.p2"),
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
      <LegalSection title={t("contact.title")} paragraphs={[t("contact.p1")]} />
    </article>
  );
}
