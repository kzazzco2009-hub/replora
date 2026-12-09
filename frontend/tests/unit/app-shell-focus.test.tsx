import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../../src/components/shell/app-shell";
import { ThemeProvider } from "../../src/components/theme/theme-provider";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

const route = vi.hoisted(() => ({ pathname: "/en/new-run" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useParams: () => ({ locale: "en" }),
}));
vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn() }),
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

/** After a client navigation focus goes to the new page's <main>, not <body> (P11 F-08). */
describe.each([
  { locale: "en", dir: "ltr", messages: en },
  { locale: "ar", dir: "rtl", messages: ar },
] as const)("AppShell focus on navigation (dir=$dir)", (setup) => {
  function shell() {
    const client = new QueryClient();
    return (
      <div dir={setup.dir}>
        <NextIntlClientProvider locale={setup.locale} messages={setup.messages}>
          <QueryClientProvider client={client}>
            <ThemeProvider defaultTheme="system">
              <AppShell>
                <p>page</p>
              </AppShell>
            </ThemeProvider>
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>
    );
  }

  it("leaves focus alone on the first render and focuses <main> when the path changes", () => {
    route.pathname = "/en/new-run";
    const view = render(shell());
    expect(document.activeElement).toBe(document.body);
    view.rerender(shell());
    expect(document.activeElement).toBe(document.body);

    route.pathname = "/en/runs/r1/review";
    view.rerender(shell());
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });
});
