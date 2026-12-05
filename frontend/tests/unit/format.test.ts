import { describe, expect, it } from "vitest";
import { createFormatters } from "../../src/lib/format";

const plain = (text: string) => text.replace(/[  ]/g, " ");
const ARABIC_INDIC = /[٠-٩]/;

describe("formatDateTime: user timezone, values are UTC", () => {
  it.each([
    ["UTC", "2026-12-04T22:30:00Z", "Dec 4, 2026, 10:30 PM"],
    ["Africa/Cairo", "2026-12-04T22:30:00Z", "Dec 5, 2026, 12:30 AM"],
    ["America/New_York", "2026-03-08T06:59:00Z", "Mar 8, 2026, 1:59 AM"],
    ["America/New_York", "2026-03-08T07:00:00Z", "Mar 8, 2026, 3:00 AM"],
  ])("%s at %s", (timeZone, value, expected) => {
    const { formatDateTime } = createFormatters({ locale: "en", timeZone });
    expect(plain(formatDateTime(value))).toBe(expected);
  });

  it("falls back to the browser zone for a missing or invalid timezone", () => {
    const browser = createFormatters({ locale: "en" }).formatDateTime(
      "2026-12-04T22:30:00Z",
    );
    for (const timeZone of [undefined, "", "Not/AZone"]) {
      const { formatDateTime } = createFormatters({ locale: "en", timeZone });
      expect(formatDateTime("2026-12-04T22:30:00Z")).toBe(browser);
    }
  });

  it("formatDate drops the time", () => {
    const { formatDate } = createFormatters({
      locale: "en",
      timeZone: "Africa/Cairo",
    });
    expect(formatDate("2026-12-04T22:30:00Z")).toBe("Dec 5, 2026");
  });
});

describe.each(["en", "ar"])("digits (%s)", (locale) => {
  const sample = (digits: "latn" | "arab") => {
    const f = createFormatters({ locale, timeZone: "Africa/Cairo", digits });
    return [
      f.formatNumber(1234),
      f.formatDateTime("2026-12-04T22:30:00Z"),
      f.formatBytes(1536),
    ];
  };

  it("uses Western digits by default, even in Arabic", () => {
    const f = createFormatters({ locale });
    expect(f.formatNumber(1234)).toMatch(/1.?234/);
    expect(sample("latn").join(" ")).not.toMatch(ARABIC_INDIC);
  });

  it("uses Arabic-Indic digits for numbers, dates and sizes when asked", () => {
    for (const text of sample("arab")) expect(text).toMatch(ARABIC_INDIC);
    expect(
      createFormatters({ locale, digits: "arab" }).formatNumber(1234),
    ).toMatch(/^[٠-٩٬,]+$/);
  });
});

describe("formatBytes", () => {
  it.each([
    [512, "512 B"],
    [1536, "1.5 KB"],
    [2048, "2.0 KB"],
    [52_428_800, "50.0 MB"],
  ])("%i", (bytes, expected) => {
    expect(createFormatters({ locale: "en" }).formatBytes(bytes)).toBe(
      expected,
    );
  });
});
