"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Segmented, SegmentedOption } from "@/components/ui/segmented";

const OPTIONS = [
  { value: "light", Icon: Sun },
  { value: "dark", Icon: Moon },
  { value: "system", Icon: Monitor },
] as const;

function noopSubscribe() {
  return () => {};
}

/** False on the server and on the client's first render, true after mount. */
function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

export function ThemeToggle() {
  const t = useTranslations("theme.toggle");
  const { theme, setTheme } = useTheme();
  // `theme` is unknown on the server and on the client's first render
  // (next-themes avoids guessing to prevent a hydration mismatch), so no
  // option is marked pressed until after mount.
  const mounted = useMounted();

  return (
    <Segmented label={t("groupLabel")}>
      {OPTIONS.map(({ value, Icon }) => (
        <SegmentedOption
          key={value}
          selected={mounted && theme === value}
          onClick={() => setTheme(value)}
        >
          <Icon aria-hidden="true" className="size-5" />
          <span className="sr-only">{t(value)}</span>
        </SegmentedOption>
      ))}
    </Segmented>
  );
}
