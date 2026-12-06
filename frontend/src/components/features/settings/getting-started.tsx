"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/routing";
import { writeOnboarding } from "@/lib/onboarding";

/** P10.9: brings the first-run "Try it with sample files" card back on Home. */
export function GettingStarted() {
  const t = useTranslations("settings");
  const router = useRouter();
  return (
    <section
      aria-labelledby="getting-started-heading"
      className="grid justify-items-start gap-1 rounded-panel border border-line p-4"
    >
      <h2 id="getting-started-heading" className="text-sm font-medium">
        {t("gettingStarted")}
      </h2>
      <p className="text-sm text-ink-muted">{t("gettingStartedHelp")}</p>
      <Button
        variant="secondary"
        className="motion-reduce:transition-none"
        onClick={() => {
          writeOnboarding("pinned");
          router.push("/");
        }}
      >
        {t("showGettingStarted")}
      </Button>
    </section>
  );
}
