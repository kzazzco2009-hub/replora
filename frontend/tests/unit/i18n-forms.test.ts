import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { createFormatters } from "../../src/lib/format";

/** One count for each Arabic plural category. */
const COUNTS = {
  zero: 0,
  one: 1,
  two: 2,
  few: 3,
  many: 11,
  other: 100,
} as const;

type Tree = { [key: string]: string | Tree };

function pluralMessages(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([name, value]) => {
    if (typeof value !== "string") {
      return pluralMessages(value, `${prefix}${name}.`);
    }
    return /,\s*plural\s*,/.test(value) ? [[`${prefix}${name}`, value]] : [];
  });
}

type Translate = (
  key: string,
  values: Record<string, string | number>,
) => string;

const translator = (locale: "ar" | "en") =>
  createTranslator({
    locale,
    messages: (locale === "ar" ? ar : en) as Tree,
    onError: (error) => {
      throw error;
    },
  }) as unknown as Translate;

describe("T9.3: Arabic plural forms", () => {
  it("uses the six categories these counts stand for", () => {
    const rules = new Intl.PluralRules("ar");
    for (const [category, count] of Object.entries(COUNTS)) {
      expect(rules.select(count)).toBe(category);
    }
  });

  it("renders a different wording for each category", () => {
    const t = translator("ar");
    const number = new Intl.NumberFormat("ar");
    expect(
      Object.values(COUNTS).map((count) =>
        t("runReview.nodeIssues", { count }),
      ),
    ).toEqual([
      "لا مشكلات",
      "مشكلة واحدة",
      "مشكلتان",
      `${number.format(3)} مشكلات`,
      `${number.format(11)} مشكلة`,
      `${number.format(100)} مشكلة`,
    ]);
  });

  it.each(pluralMessages(ar as Tree))(
    "formats %s for every category, leaving no syntax behind",
    (key, message) => {
      const t = translator("ar");
      const names = [...message.matchAll(/\{(\w+)/g)].map(([, name]) => name);
      const plurals = [...message.matchAll(/\{(\w+),\s*plural/g)].map(
        ([, name]) => name,
      );
      for (const count of Object.values(COUNTS)) {
        const values = Object.fromEntries(
          names.map((name) => [
            name,
            plurals.includes(name) ? count : `<${count}>`,
          ]),
        );
        expect(t(key, values)).not.toMatch(/[{}#]/);
      }
    },
  );

  it("has the same plural messages in English", () => {
    const keys = (tree: object) => pluralMessages(tree as Tree).map(([k]) => k);
    expect(keys(en).sort()).toEqual(keys(ar).sort());
  });
});

describe("T9.3: numbers and dates follow the locale", () => {
  const ARABIC_LETTERS = /[ء-ي]/;
  const at = "2026-12-04T22:30:00Z";

  it("words a date and time in the app's language", () => {
    const text = (locale: string) =>
      createFormatters({ locale, timeZone: "Africa/Cairo" }).formatDateTime(at);
    expect(text("ar")).toMatch(ARABIC_LETTERS);
    expect(text("en")).not.toMatch(ARABIC_LETTERS);
  });

  it("groups and marks decimals as the locale does", () => {
    for (const locale of ["en", "ar"]) {
      expect(createFormatters({ locale }).formatNumber(1234567.5)).toBe(
        new Intl.NumberFormat(locale, { numberingSystem: "latn" }).format(
          1234567.5,
        ),
      );
    }
  });
});
