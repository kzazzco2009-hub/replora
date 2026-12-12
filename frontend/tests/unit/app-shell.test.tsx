import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import tailwind from "@tailwindcss/postcss";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import postcss, { type Root } from "postcss";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AppShell } from "../../src/components/shell/app-shell";
import { ThemeProvider } from "../../src/components/theme/theme-provider";
import ar from "../../messages/ar.json";
import messages from "../../messages/en.json";

const route = vi.hoisted(() => ({ pathname: "/en" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useParams: () => ({ locale: "en" }),
}));
vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn() }),
}));

// next-themes reads this on mount; jsdom has no real media query engine.
window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: false,
  media: query,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

function renderShell() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <ThemeProvider defaultTheme="system">
          <AppShell>
            <p>page content</p>
          </AppShell>
        </ThemeProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe("AppShell", () => {
  it("renders the sidebar, icon rail and bottom tab bar, with Home active for the current path", () => {
    renderShell();
    expect(
      screen.getAllByRole("navigation", { name: "Primary navigation" }),
    ).toHaveLength(3);
    for (const link of screen.getAllByRole("link", { name: "Home" })) {
      expect(link.getAttribute("aria-current")).toBe("page");
    }
  });

  it.each([
    ["/en/runs", "Runs"],
    ["/en/runs/01HZ/results", "Runs"],
    ["/en/runs/01HZ/review", "Runs"],
    ["/en/settings/members", "Settings"],
    ["/en/new-run", "New run"],
  ])(
    "marks the section of %s as current, and only that one (P11 C-08)",
    (pathname, name) => {
      route.pathname = pathname;
      try {
        renderShell();
        const current = screen
          .getAllByRole("link")
          .filter((link) => link.getAttribute("aria-current") === "page");
        expect(current.length).toBeGreaterThan(0);
        for (const link of current) expect(link.textContent).toBe(name);
      } finally {
        route.pathname = "/en";
      }
    },
  );

  it("renders page content in one <main>, reachable by a skip link", () => {
    renderShell();
    const main = screen.getByRole("main");
    expect(main.textContent).toContain("page content");
    expect(main.getAttribute("id")).toBe("main-content");
    expect(
      screen
        .getByRole("link", { name: "Skip to main content" })
        .getAttribute("href"),
    ).toBe("#main-content");
  });

  it("shows the user menu once useMe resolves", async () => {
    renderShell();
    expect(await screen.findByText("سلمى")).toBeTruthy();
  });
});

describe("AppShell responsive CSS", () => {
  let css: Root;

  beforeAll(async () => {
    const base = join(import.meta.dirname, "../../src");
    const from = join(base, "app/globals.css");
    const input = await readFile(from, "utf8");
    const result = await postcss([
      tailwind({ base, optimize: { minify: false } }),
    ]).process(input, { from });
    css = result.root;
  });

  function valueAtWidth(
    element: HTMLElement,
    property: string,
    width: number,
    initial: string,
  ) {
    // Only the shell's single-class rules in the compiled stylesheet are
    // evaluated here. The default initial font size is 16 CSS px.
    let value = initial;
    css.walkDecls(property, (declaration) => {
      const rule = declaration.parent;
      if (rule?.type !== "rule" || !rule.selector.startsWith(".")) return;
      const className = rule.selector.slice(1).replaceAll("\\:", ":");
      if (!element.classList.contains(className)) return;

      const parent = rule.parent;
      if (parent?.type === "atrule" && parent.name === "media") {
        const breakpoint = /^\((?:min-width:\s*|width >= )([\d.]+)rem\)$/.exec(
          parent.params,
        )?.[1];
        expect(breakpoint, parent.params).toBeDefined();
        if (width < Number(breakpoint) * 16) return;
      }
      value = declaration.value;
    });
    return value;
  }

  const displayAtWidth = (nav: HTMLElement, width: number) =>
    valueAtWidth(nav, "display", width, "block");

  describe.each([
    { locale: "en", dir: "ltr", messages },
    { locale: "ar", dir: "rtl", messages: ar },
  ] as const)("dir=$dir", ({ locale, messages }) => {
    it.each([
      { width: 1440, direction: "row" },
      { width: 820, direction: "row" },
      { width: 639, direction: "column" },
      { width: 390, direction: "column" },
    ])(
      "puts the rail beside the content, not above it, at $width px ($direction)",
      ({ width, direction }) => {
        const { container } = render(
          <div dir={locale === "en" ? "ltr" : "rtl"}>
            <NextIntlClientProvider locale={locale} messages={messages}>
              <QueryClientProvider client={new QueryClient()}>
                <ThemeProvider defaultTheme="system">
                  <AppShell>
                    <p>page content</p>
                  </AppShell>
                </ThemeProvider>
              </QueryClientProvider>
            </NextIntlClientProvider>
          </div>,
        );
        const root = container.querySelector<HTMLElement>(
          "a[href='#main-content']",
        )?.parentElement;
        expect(root).toBeTruthy();
        expect(
          valueAtWidth(root as HTMLElement, "flex-direction", width, "row"),
        ).toBe(direction);
      },
    );

    it.each([
      { width: 1440, sidebar: "flex", rail: "none", tabs: "none" },
      { width: 820, sidebar: "none", rail: "flex", tabs: "none" },
      { width: 390, sidebar: "none", rail: "none", tabs: "flex" },
    ])(
      "selects the expected navigation at $width px",
      ({ width, sidebar, rail, tabs }) => {
        const client = new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        });
        const { container } = render(
          <div dir={locale === "en" ? "ltr" : "rtl"}>
            <NextIntlClientProvider locale={locale} messages={messages}>
              <QueryClientProvider client={client}>
                <ThemeProvider defaultTheme="system">
                  <AppShell>
                    <p>page content</p>
                  </AppShell>
                </ThemeProvider>
              </QueryClientProvider>
            </NextIntlClientProvider>
          </div>,
        );
        const navs = container.querySelectorAll<HTMLElement>("nav");
        expect(navs).toHaveLength(3);
        expect(
          Array.from(navs, (nav) => nav.getAttribute("aria-label")),
        ).toEqual(Array(3).fill(messages.shell.primaryNav));
        expect(Array.from(navs, (nav) => displayAtWidth(nav, width))).toEqual([
          sidebar,
          rail,
          tabs,
        ]);
      },
    );
  });
});
