"use client";

import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, type ReactNode } from "react";
import { LocaleSwitch } from "@/components/locale/locale-switch";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useCan } from "@/lib/use-can";
import { BottomTabBar } from "./bottom-tab-bar";
import { NAV_ITEMS } from "./nav-items";
import { IconRail, Sidebar, type ShellNavItem } from "./side-nav";
import { UserMenu } from "./user-menu";

export function AppShell({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations("nav");
  const shellT = useTranslations("shell");
  const navLabel = shellT("primaryNav");
  const main = useRef<HTMLElement>(null);
  const canStart = useCan("runs.create");
  const shownPath = useRef(pathname);
  // A client navigation unmounts the clicked link or button: move focus to the
  // new page instead of <body>. The first render keeps its natural focus.
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    main.current?.focus();
  }, [pathname]);

  const items: ShellNavItem[] = NAV_ITEMS.filter(
    (item) => canStart || item.id !== "newRun",
  ).map((item) => {
    const href = `/${locale}${item.path}`;
    return {
      id: item.id,
      href,
      label: t(item.id),
      icon: item.icon,
      // A page under a section (a run, a settings sub-page) keeps its section marked; Home only matches itself.
      active:
        pathname === href ||
        (item.path !== "" && pathname.startsWith(`${href}/`)),
    };
  });

  return (
    // `isolate`: no z-index on a page can lift it over a dialog, which is portalled next to this.
    <div className="isolate flex min-h-dvh flex-col sm:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2"
      >
        {shellT("skipToContent")}
      </a>
      <Sidebar items={items} navLabel={navLabel} />
      <IconRail items={items} navLabel={navLabel} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-2 border-b border-line p-2">
          <LocaleSwitch />
          <ThemeToggle />
          <UserMenu />
        </header>
        <main
          ref={main}
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 pb-20 outline-none sm:pb-4"
        >
          {children}
        </main>
      </div>
      <BottomTabBar items={items} navLabel={navLabel} moreLabel={t("more")} />
    </div>
  );
}
