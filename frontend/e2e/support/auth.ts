import { expect, type Page } from "@playwright/test";
import { emailLink } from "./mail";
import { translator, type Locale } from "./messages";

export const password = "Correct-Horse-Battery-9";

/** A new address per call, so specs never share a user. */
export const newEmail = () =>
  `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

/** Signs a new user up through the UI and opens the verification link from the mail log. */
export async function signUpAndVerify(
  page: Page,
  locale: Locale,
  email: string,
  displayName: string,
) {
  const t = translator(locale);
  await page.goto(`/${locale}/sign-up`);
  await page.getByLabel(t("auth.signUp.emailLabel")).fill(email);
  await page.getByLabel(t("auth.signUp.displayNameLabel")).fill(displayName);
  await page
    .getByLabel(t("auth.signUp.passwordLabel"), { exact: true })
    .fill(password);
  await page.getByRole("button", { name: t("auth.signUp.submit") }).click();
  await expect(
    page.getByRole("heading", { name: t("auth.signUp.checkEmailHeading") }),
  ).toBeVisible();

  await page.goto(await emailLink(email, "verify-email"));
  await expect(
    page.getByRole("heading", { name: t("auth.verifyEmail.successHeading") }),
  ).toBeVisible();
}

/** Fills the sign-in form and submits it. */
export async function signIn(
  page: Page,
  locale: Locale,
  email: string,
  secret: string,
) {
  const t = translator(locale);
  await page.goto(`/${locale}/sign-in`);
  await page.getByLabel(t("auth.signIn.emailLabel")).fill(email);
  await page
    .getByLabel(t("auth.signIn.passwordLabel"), { exact: true })
    .fill(secret);
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
}

/** Opens the user menu and signs out. */
export async function signOut(page: Page, locale: Locale, displayName: string) {
  await page.getByText(displayName).click();
  await page
    .getByRole("button", { name: translator(locale)("shell.signOut") })
    .click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
}
