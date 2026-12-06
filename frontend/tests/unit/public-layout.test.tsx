import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import PublicLayout from "../../src/app/[locale]/(public)/layout";
import { ThemeProvider } from "../../src/components/theme/theme-provider";
import messages from "../../messages/en.json";

vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

function renderLayout() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ThemeProvider defaultTheme="system">
        <PublicLayout>
          <p>page content</p>
        </PublicLayout>
      </ThemeProvider>
    </NextIntlClientProvider>,
  );
}

describe("PublicLayout", () => {
  it("renders a skip link and the main landmark around the children", () => {
    renderLayout();

    const main = screen.getByRole("main");
    expect(main.getAttribute("id")).toBe("main-content");
    expect(main.textContent).toContain("page content");
  });

  it("links the brand to /welcome, not the authenticated home", () => {
    renderLayout();
    expect(
      screen.getByRole("link", { name: "Replora" }).getAttribute("href"),
    ).toBe("/welcome");
  });

  it("links to the privacy and terms pages in the footer", () => {
    renderLayout();
    expect(
      screen.getByRole("link", { name: "Privacy policy" }).getAttribute("href"),
    ).toBe("/privacy");
    expect(
      screen.getByRole("link", { name: "Terms of use" }).getAttribute("href"),
    ).toBe("/terms");
  });
});
