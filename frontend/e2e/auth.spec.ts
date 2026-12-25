import { expect, test } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { emailLink } from "./support/mail";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { demo } from "./support/seed";

// Each spec starts signed out and makes its own user (the seeded demo user is only read).
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`sign up, verify, sign in and sign out (${locale})`, async ({
    page,
  }) => {
    const email = newEmail();
    await signUpAndVerify(page, locale, email, "Sign Up User");

    await signIn(page, locale, email, password);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    await page.getByText("Sign Up User").click();
    await page.getByRole("button", { name: t("shell.signOut") }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));

    await page.goto(`/${locale}/runs`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
    await page.goto(`/${locale}`);
    await expect(page).toHaveURL(new RegExp(`/${locale}/welcome$`));
  });

  test(`forgot and reset the password (${locale})`, async ({ page }) => {
    const email = newEmail();
    const changed = "Another-Horse-Battery-7";
    await signUpAndVerify(page, locale, email, "Reset User");

    await page.goto(`/${locale}/forgot-password`);
    await page.getByLabel(t("auth.forgotPassword.emailLabel")).fill(email);
    await page
      .getByRole("button", { name: t("auth.forgotPassword.submit") })
      .click();
    await expect(
      page.getByRole("heading", {
        name: t("auth.forgotPassword.checkEmailHeading"),
      }),
    ).toBeVisible();

    await page.goto(await emailLink(email, "reset-password"));
    await page
      .getByLabel(t("auth.resetPassword.passwordLabel"), { exact: true })
      .fill(changed);
    await page
      .getByRole("button", { name: t("auth.resetPassword.submit") })
      .click();
    await expect(
      page.getByRole("heading", {
        name: t("auth.resetPassword.successHeading"),
      }),
    ).toBeVisible();

    await signIn(page, locale, email, changed);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });

  test(`a wrong password shows the error copy (${locale})`, async ({
    page,
  }) => {
    await signIn(page, locale, demo.email, "not the password");
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: t("errors.problem.INVALID_CREDENTIALS") }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
  });
}
