import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { authStatePath } from "./run-dir";
import type { Seed } from "./flow";
import type { Locale } from "./messages";
import type { Screen } from "./screens";

export const viewports = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1440, height: 900 },
} as const;
export type Theme = "light" | "dark";
export interface Combo {
  viewport: keyof typeof viewports;
  theme: Theme;
  locale: Locale;
}

/**
 * Opens a screen the way a user sees it. The theme is set as the app reads it: next-themes
 * (`attribute="data-theme"`) takes it from localStorage `theme`, and the server render from the
 * `theme` cookie (see src/lib/theme-cookie.ts); both are set, and `data-theme` is asserted.
 * Animations are off through `reducedMotion: "reduce"`. Waits use web-first assertions only.
 */
const opened: BrowserContext[] = [];

/** Closes every context `visit` opened; call it in `afterEach` so one run does not pile up browsers. */
export async function closeVisited() {
  await Promise.all(opened.splice(0).map((context) => context.close()));
}

export async function visit(
  browser: Browser,
  screen: Screen,
  { viewport, theme, locale }: Combo,
  seed: Seed,
  /** Runs on the new context before the screen loads (routes, clock). */
  setUp?: (context: BrowserContext) => Promise<void>,
): Promise<Page> {
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    viewport: viewports[viewport],
    locale: locale === "ar" ? "ar-EG" : "en-US",
    colorScheme: theme,
    timezoneId: "UTC",
    reducedMotion: "reduce",
    storageState:
      screen.auth === "in" ? authStatePath() : { cookies: [], origins: [] },
  });
  await context.addCookies([
    { name: "theme", value: theme, url: "http://localhost:3000" },
  ]);
  await context.addInitScript(
    (value) => localStorage.setItem("theme", value),
    theme,
  );
  opened.push(context);
  await setUp?.(context);
  const page = await context.newPage();
  await page.goto(`/${locale}${screen.path(seed)}`);
  // The dev server's own "N" indicator is not part of the app.
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await screen.prepare?.(page, locale);

  if (!screen.bare) {
    const html = page.locator("html");
    await expect(html).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await expect(html).toHaveAttribute("data-theme", theme);
  }
  await expect(page.locator("h1, h2").first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
