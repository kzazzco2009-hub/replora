import { useLocale } from "next-intl";
import { useMemo, useSyncExternalStore } from "react";
import { useMe } from "./api/use-me";
import {
  createFormatters,
  readDigits,
  subscribeDigits,
  type Digits,
} from "./format";

/** The display-only digits preference (client-side, default Western). */
export function useDigits(): Digits {
  return useSyncExternalStore<Digits>(
    subscribeDigits,
    readDigits,
    () => "latn",
  );
}

/** Formatters for the active locale, the profile timezone and the digits preference. */
export function useFormatters() {
  const locale = useLocale();
  const timeZone = useMe().data?.timezone;
  const digits = useDigits();
  return useMemo(
    () => createFormatters({ locale, timeZone, digits }),
    [locale, timeZone, digits],
  );
}
