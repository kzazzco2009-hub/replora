import { expect, test, type Page } from "@playwright/test";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { demo } from "./support/seed";

// T9.6: each test starts signed out.
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** Submits the sign-in form that is already open, keeping its `returnTo`. */
async function submitSignIn(page: Page, locale: Locale) {
  const t = translator(locale);
  await page.getByLabel(t("auth.signIn.emailLabel")).fill(demo.email);
  await page
    .getByLabel(t("auth.signIn.passwordLabel"), { exact: true })
    .fill(demo.password);
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
}

for (const locale of ["en", "ar"] as const) {
  test(`a protected page asks to sign in, then opens (${locale})`, async ({
    page,
  }) => {
    await page.goto(`/${locale}/files`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in\\?`));
    expect(new URL(page.url()).searchParams.get("returnTo")).toBe(
      `/${locale}/files`,
    );

    await submitSignIn(page, locale);
    await expect(page).toHaveURL(`/${locale}/files`);
    await expect(
      page.getByRole("heading", { name: translator(locale)("nav.files") }),
    ).toBeVisible();
  });

  for (const hostile of ["https://evil.com", "//evil.com"]) {
    test(`returnTo=${hostile} is ignored (${locale})`, async ({ page }) => {
      const outside: string[] = [];
      // Never reach the real host, even if the app tried to.
      await page.route(
        (url) => url.hostname === "evil.com",
        (route) => {
          outside.push(route.request().url());
          return route.abort();
        },
      );

      await page.goto(
        `/${locale}/sign-in?returnTo=${encodeURIComponent(hostile)}`,
      );
      await submitSignIn(page, locale);

      await expect(page).toHaveURL(`/${locale}`);
      expect(outside).toEqual([]);
    });
  }
}
