const ARABIC_INDIC_START = 0x0660;
const EXTENDED_ARABIC_INDIC_START = 0x06f0;

/**
 * Maps Arabic-Indic (U+0660-0669) and Extended Arabic-Indic (U+06F0-06F9)
 * digits to ASCII "0"-"9"; every other character is unchanged. An Arabic
 * keyboard produces these for a TOTP/MFA code, which the backend rejects.
 */
export function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (char) => {
    const codePoint = char.codePointAt(0) as number;
    const base =
      codePoint >= EXTENDED_ARABIC_INDIC_START
        ? EXTENDED_ARABIC_INDIC_START
        : ARABIC_INDIC_START;
    return String(codePoint - base);
  });
}
