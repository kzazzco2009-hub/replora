import { describe, expect, it } from "vitest";
import { legalDocuments } from "../../src/lib/legal";

const shape = (document: (typeof legalDocuments)["terms"]["en"]) => ({
  version: document.version,
  effective: document.effective,
  paragraphsPerSection: document.sections.map((s) => s.paragraphs.length),
});

describe.each(Object.entries(legalDocuments))(
  "legal content: %s",
  (_name, { en, ar }) => {
    it("has the same version, date and structure in EN and AR", () => {
      expect(shape(ar)).toEqual(shape(en));
    });

    it("is plain text: no HTML and no Markdown links", () => {
      const strings = [en, ar].flatMap((document) => [
        document.version,
        document.effective,
        ...document.sections.flatMap((s) => [s.title, ...s.paragraphs]),
      ]);
      expect(
        strings.filter((s) => s.includes("<") || s.includes("](")),
      ).toEqual([]);
    });
  },
);
