import privacyAr from "../../content/legal/privacy.ar.json";
import privacyEn from "../../content/legal/privacy.en.json";
import termsAr from "../../content/legal/terms.ar.json";
import termsEn from "../../content/legal/terms.en.json";
import { operatorFacts } from "./legal-operator";

/** One versioned legal document, plain text only (docs/frontend/legal-content.md). */
export interface LegalDocument {
  version: string;
  /** ISO date, YYYY-MM-DD. */
  effective: string;
  /** An empty `title` is an opening section with no heading. */
  sections: { title: string; paragraphs: string[] }[];
}

export const legalDocuments = {
  privacy: { en: privacyEn, ar: privacyAr },
  terms: { en: termsEn, ar: termsAr },
} satisfies Record<string, Record<"en" | "ar", LegalDocument>>;

/** The document for a locale, with the operator facts filled in on the server. */
export function legalDocument(
  name: keyof typeof legalDocuments,
  locale: string,
): LegalDocument {
  const document = legalDocuments[name][locale === "ar" ? "ar" : "en"];
  const facts: Record<string, string> = operatorFacts();
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => facts[key]);
  return {
    ...document,
    sections: document.sections.map(({ title, paragraphs }) => ({
      title,
      paragraphs: paragraphs.map(fill),
    })),
  };
}
