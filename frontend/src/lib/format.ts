/** Display-only digits: Western 0-9 (default) or Arabic-Indic ٠-٩. Never sent to the API. */
export type Digits = "latn" | "arab";

const STORAGE_KEY = "replora.digits";
const CHANGE_EVENT = "replora:digits";
const BYTE_UNITS = ["B", "KB", "MB", "GB"] as const;

let remembered: Digits = "latn";

export function readDigits(): Digits {
  try {
    return localStorage.getItem(STORAGE_KEY) === "arab" ? "arab" : "latn";
  } catch {
    return remembered;
  }
}

export function writeDigits(digits: Digits): void {
  remembered = digits;
  try {
    localStorage.setItem(STORAGE_KEY, digits);
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeDigits(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export interface FormatterOptions {
  locale: string;
  /** IANA name from the user profile. Missing or invalid: the browser zone. */
  timeZone?: string;
  digits?: Digits;
}

function validZone(timeZone: string | undefined): string | undefined {
  try {
    return timeZone
      ? new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Dates, numbers and sizes through `Intl`, in the user's zone (all values
 * are UTC) and the app locale. Ids, codes, hashes, file names and emails are
 * never passed through here.
 */
export function createFormatters({
  locale,
  timeZone,
  digits = "latn",
}: FormatterOptions) {
  const zone = validZone(timeZone);
  const numberingSystem = digits;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: zone,
    numberingSystem,
  });
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
    numberingSystem,
  });
  const number = new Intl.NumberFormat(locale, { numberingSystem });
  const decimal = new Intl.NumberFormat(locale, {
    numberingSystem,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return {
    formatDate: (value: string | number | Date) => date.format(new Date(value)),
    formatDateTime: (value: string | number | Date) =>
      dateTime.format(new Date(value)),
    formatNumber: (value: number) => number.format(value),
    /** "1.5 KB": 1024-based, English units, one decimal from KB up. */
    formatBytes(bytes: number) {
      let value = bytes;
      let unit = 0;
      while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
        value /= 1024;
        unit += 1;
      }
      const text = unit === 0 ? number.format(value) : decimal.format(value);
      return `${text} ${BYTE_UNITS[unit]}`;
    },
  };
}

export type Formatters = ReturnType<typeof createFormatters>;
