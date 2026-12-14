import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { SettingsBackLink } from "../../src/components/features/settings/settings-back-link";

const route = vi.hoisted(() => ({ pathname: "/settings" }));
vi.mock("@/i18n/routing", () => ({
  usePathname: () => route.pathname,
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe.each([
  { locale: "en", messages: en },
  { locale: "ar", messages: ar },
] as const)(
  "settings back link ($locale, P11 C-11)",
  ({ locale, messages }) => {
    function show(pathname: string) {
      route.pathname = pathname;
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <SettingsBackLink />
        </NextIntlClientProvider>,
      );
    }

    it.each([
      "/settings/members",
      "/settings/security",
      "/settings/data",
      "/settings/delete-account",
    ])("leads back to Settings from %s", (pathname) => {
      show(pathname);
      const link = screen.getByRole("link", {
        name: messages.settings.backToSettings,
      });
      expect(link.getAttribute("href")).toBe("/settings");
    });

    it("is not shown on Settings itself", () => {
      show("/settings");
      expect(screen.queryByRole("link")).toBeNull();
    });
  },
);
