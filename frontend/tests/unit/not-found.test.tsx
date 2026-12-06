import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import UnmatchedPage from "../../src/app/[locale]/[...rest]/page";
import NotFoundPage from "../../src/app/[locale]/not-found";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

vi.mock("@/i18n/routing", () => ({
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

const notFound = vi.fn(() => {
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

describe.each([
  { locale: "en", dir: "ltr", messages: en },
  { locale: "ar", dir: "rtl", messages: ar },
] as const)("NotFoundPage ($locale, dir=$dir)", ({ locale, dir, messages }) => {
  it("names the problem and links back home", () => {
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <NotFoundPage />
        </NextIntlClientProvider>
      </div>,
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: messages.notFound.heading,
      }),
    ).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("id")).toBe("main-content");
    const home = screen.getByRole("link", { name: messages.notFound.home });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.className).toContain("min-h-11");
  });
});

describe("UnmatchedPage", () => {
  it("raises a 404 so the locale not-found page renders", () => {
    expect(() => UnmatchedPage()).toThrow("404");
    expect(notFound).toHaveBeenCalled();
  });
});
