import { describe, expect, it } from "vitest";
import { normalizeDigits } from "../../src/lib/normalize-digits";

describe("normalizeDigits", () => {
  it("maps Arabic-Indic digits to ASCII", () => {
    expect(normalizeDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
  });

  it("maps Extended Arabic-Indic digits to ASCII", () => {
    expect(normalizeDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
  });

  it("converts a mix of both scripts and ASCII digits", () => {
    expect(normalizeDigits("١2۳4٥")).toBe("12345");
  });

  it("leaves plain ASCII and other characters unchanged", () => {
    expect(normalizeDigits("123456")).toBe("123456");
    expect(normalizeDigits("r3c0v3ry-code")).toBe("r3c0v3ry-code");
    expect(normalizeDigits("")).toBe("");
  });
});
