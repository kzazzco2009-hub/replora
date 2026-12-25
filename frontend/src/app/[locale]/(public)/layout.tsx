"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LocaleSwitch } from "@/components/locale/locale-switch";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Link } from "@/i18n/routing";

/** Shared shell for the signed-out public pages (design.md §5): no app shell. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  const shellT = useTranslations("shell");
  const homeT = useTranslations("home");
  const footerT = useTranslations("publicFooter");

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2"
      >
        {shellT("skipToContent")}
      </a>
      <header className="flex flex-wrap items-center justify-between gap-2 p-4">
        <Link
          href="/welcome"
          className="inline-flex min-h-11 items-center text-lg font-semibold text-ink"
        >
          {homeT("title")}
        </Link>
        <div className="flex items-center gap-2">
          <LocaleSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main
        id="main-content"
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-8"
      >
        {children}
      </main>
      <footer className="flex flex-wrap items-center justify-center gap-4 p-4 text-sm text-ink-muted">
        <Link
          href="/privacy"
          className="inline-flex min-h-11 items-center hover:underline"
        >
          {footerT("privacy")}
        </Link>
        <Link
          href="/terms"
          className="inline-flex min-h-11 items-center hover:underline"
        >
          {footerT("terms")}
        </Link>
      </footer>
    </div>
  );
}
