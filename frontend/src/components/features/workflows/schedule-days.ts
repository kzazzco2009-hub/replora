/** ISO week days in the order a week is read: Monday is 1. 2024-01-01 was a Monday. */
export const isoDays = [1, 2, 3, 4, 5, 6, 7];

export const dayName = (locale: string, day: number) =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, day),
  );

/** `orders 2026-12.csv` → `orders*.csv`: next week's file is likely named alike. */
export function suggestPattern(fileName: string | null | undefined) {
  if (!fileName) return "";
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const start = stem.replace(/[\p{Nd}\s._()-]+$/u, "");
  return `${start}*${dot > 0 ? fileName.slice(dot) : ""}`;
}
