import { useTranslations } from "next-intl";
import { buttonClassName } from "@/components/ui/button";
import { Link } from "@/i18n/routing";

const STEP_KEYS = ["step1", "step2", "step3"] as const;

/** P17.8: the public landing page — what Replora does, then sign up. */
export default function WelcomePage() {
  const t = useTranslations("welcome");

  return (
    <div className="space-y-12">
      <section className="space-y-4 text-center">
        <h1 className="text-3xl font-semibold text-ink">{t("title")}</h1>
        <p className="mx-auto max-w-2xl text-base text-ink-muted">
          {t("subtitle")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/sign-up" className={buttonClassName("primary")}>
            {t("ctaSignUp")}
          </Link>
          <Link href="/sign-in" className={buttonClassName("secondary")}>
            {t("ctaSignIn")}
          </Link>
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-center text-xl font-semibold text-ink">
          {t("howItWorks.title")}
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEP_KEYS.map((step, index) => (
            <li
              key={step}
              className="space-y-1 rounded-panel border border-line bg-surface-raised p-4"
            >
              <span className="text-sm font-medium text-petrol">
                {index + 1}
              </span>
              <h3 className="font-medium text-ink">
                {t(`howItWorks.${step}Title`)}
              </h3>
              <p className="text-sm text-ink-muted">
                {t(`howItWorks.${step}Body`)}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
