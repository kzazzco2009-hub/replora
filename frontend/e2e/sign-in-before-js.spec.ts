import { expect, test } from "@playwright/test";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { demo } from "./support/seed";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** Holds matching requests until `release` is called. */
function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`sign-in always shows where it is (${locale})`, async ({ page }) => {
    const scripts = gate();
    await page.route("**/_next/**/*.js*", async (route) => {
      await scripts.opened;
      await route.continue();
    });
    const home = gate();
    let homeRequested = false;
    await page.route(
      (url) => url.pathname === `/${locale}`,
      async (route) => {
        homeRequested = true;
        await home.opened;
        await route.continue();
      },
    );

    // Typed before the scripts arrive: neither click nor Enter can send it.
    await page.goto(`/${locale}/sign-in`, { waitUntil: "commit" });
    await page.getByLabel(t("auth.signIn.emailLabel")).fill(demo.email);
    const password = page.getByLabel(t("auth.signIn.passwordLabel"), {
      exact: true,
    });
    await password.fill(demo.password);
    const submit = page.locator('form button[type="submit"]');
    await expect(submit).toBeDisabled();
    await password.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in$`));

    // The same text signs in once React has loaded.
    scripts.release();
    await submit.click();

    // Signed in, next page still loading: the button keeps saying so.
    await expect.poll(() => homeRequested).toBe(true);
    await expect(submit).toHaveText(t("auth.signIn.submitPending"));
    await expect(submit).toBeDisabled();

    home.release();
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });
}
