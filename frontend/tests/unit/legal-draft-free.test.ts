import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { legalDocuments } from "../../src/lib/legal";

/** What must never reach a published page: draft marks, open items, square-bracket notes. */
const UNFINISHED = /DRAFT|OPEN ITEM|بند مفتوح|مسودة ولم|[[\]]/;

describe("the published legal text", () => {
  it.each(
    Object.entries(legalDocuments).flatMap(([name, { en, ar }]) => [
      { name: `${name} en`, document: en },
      { name: `${name} ar`, document: ar },
    ]),
  )("$name has no draft marks or open items", ({ document }) => {
    expect(
      JSON.stringify(
        document.sections.flatMap((s) =>
          s.paragraphs.filter((p) => UNFINISHED.test(p)),
        ),
      ),
    ).toBe("[]");
  });

  it("the pages carry no draft notice", () => {
    for (const messages of [en, ar]) {
      expect(messages.privacy).not.toHaveProperty("draftNotice");
      expect(messages.terms).not.toHaveProperty("draftNotice");
    }
  });

  // Decision 2026-12-04: the AI planner stays off in production.
  it("the privacy policy says no AI service gets any data", () => {
    const text = JSON.stringify(legalDocuments.privacy.en);
    expect(text).toContain("No artificial intelligence (AI) service is used");
    expect(text).not.toContain("OpenRouter");
  });
});
