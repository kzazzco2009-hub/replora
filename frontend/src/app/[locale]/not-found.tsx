import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/routing";

export default function NotFoundPage() {
  const t = useTranslations("notFound");

  return (
    <main id="main-content" className="flex min-h-dvh items-center">
      <div className="w-full">
        <EmptyState
          headingLevel="h1"
          title={t("heading")}
          description={t("body")}
          action={
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-control bg-petrol px-4 text-sm font-medium text-petrol-contrast hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              {t("home")}
            </Link>
          }
        />
      </div>
    </main>
  );
}
