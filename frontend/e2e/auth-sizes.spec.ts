import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  newEmail,
  password,
  signIn,
  signOut,
  signUpAndVerify,
} from "./support/auth";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/** T9.5: the auth screens and their validation errors on phone, tablet and laptop, EN and AR. */
const sizes = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1280, height: 800 },
};

/** `errors.validation.STRING_TOO_SHORT` for 12, as ICU renders it (the translator can't do plurals). */
const tooShort = {
  en: "Enter at least 12 characters.",
  ar: "أدخل 12 حرفًا على الأقل.",
};

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** The POSTs this page sends to one auth endpoint, to prove the browser blocked a submit. */
function posts(page: Page, endpoint: "register" | "login") {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(`/api/v1/auth/${endpoint}`))
      sent.push(request.method());
  });
  return sent;
}

/** A field error: the field is marked, described by the text, and the text sits under it. */
async function expectFieldError(field: Locator, text: string) {
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(text);
  const message = field.locator("xpath=following-sibling::p");
  await expect(message).toHaveText(text);
  const input = (await field.boundingBox())!;
  const below = (await message.boundingBox())!;
  expect(below.y).toBeGreaterThanOrEqual(input.y + input.height);
  expect(below.y - (input.y + input.height)).toBeLessThan(16);
}

/** An empty or malformed field is named by the app, under the first one, which takes focus. */
async function caughtByApp(submit: Locator, field: Locator, text: string) {
  await submit.click();
  await expectFieldError(field, text);
  await expect(field).toBeFocused();
}

async function signUpErrors(page: Page, locale: Locale) {
  const t = translator(locale);
  const missing = t("errors.validation.MISSING");
  const malformed = t("errors.validation.INVALID_EMAIL");
  const sent = posts(page, "register");
  await page.goto(`/${locale}/sign-up`);
  const email = page.getByLabel(t("auth.signUp.emailLabel"));
  const name = page.getByLabel(t("auth.signUp.displayNameLabel"));
  const secret = page.getByLabel(t("auth.signUp.passwordLabel"), {
    exact: true,
  });
  const submit = page.getByRole("button", { name: t("auth.signUp.submit") });
  await page.waitForLoadState("networkidle"); // a submit before hydration is a plain GET

  await caughtByApp(submit, email, missing);
  await expectFieldError(name, missing);
  await expectFieldError(secret, missing);
  await email.fill("not-an-email");
  await name.fill("Size User");
  await secret.fill(password);
  await caughtByApp(submit, email, malformed);
  await email.fill(newEmail());
  await name.fill("");
  await caughtByApp(submit, name, missing);
  await name.fill("Size User");
  await secret.fill("");
  await caughtByApp(submit, secret, missing);
  expect(sent).toEqual([]);

  // An address the browser accepts and the server refuses, with a short password.
  await email.fill("someone@host");
  await secret.fill("short");
  await submit.click();
  await expectFieldError(email, t("errors.validation.INVALID_EMAIL"));
  await expect(email).toBeFocused();

  await email.fill(newEmail());
  await submit.click();
  await expectFieldError(secret, tooShort[locale]);
  await expect(secret).toBeFocused();
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
}

async function signInErrors(page: Page, locale: Locale, address: string) {
  const t = translator(locale);
  const sent = posts(page, "login");
  await page.goto(`/${locale}/sign-in`);
  const email = page.getByLabel(t("auth.signIn.emailLabel"));
  const secret = page.getByLabel(t("auth.signIn.passwordLabel"), {
    exact: true,
  });
  const submit = page.getByRole("button", { name: t("auth.signIn.submit") });
  await page.waitForLoadState("networkidle");

  await caughtByApp(submit, email, t("errors.validation.MISSING"));
  await email.fill("not-an-email");
  await caughtByApp(submit, email, t("errors.validation.INVALID_EMAIL"));
  await email.fill(address);
  await caughtByApp(submit, secret, t("errors.validation.MISSING"));
  expect(sent).toEqual([]);

  // A wrong password names no field (S-26): the form alert takes the focus.
  await secret.fill("not the password at all");
  await submit.click();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: t("errors.problem.INVALID_CREDENTIALS") });
  await expect(alert).toBeVisible();
  await expect(alert.locator("..")).toBeFocused();
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
}

async function recoveryErrors(page: Page, locale: Locale) {
  const t = translator(locale);
  await page.goto(`/${locale}/forgot-password`);
  const email = page.getByLabel(t("auth.forgotPassword.emailLabel"));
  const send = page.getByRole("button", {
    name: t("auth.forgotPassword.submit"),
  });
  await page.waitForLoadState("networkidle");
  await caughtByApp(send, email, t("errors.validation.MISSING"));
  await email.fill("not-an-email");
  await caughtByApp(send, email, t("errors.validation.INVALID_EMAIL"));

  await page.goto(`/${locale}/reset-password?token=not-a-real-token`);
  const secret = page.getByLabel(t("auth.resetPassword.passwordLabel"), {
    exact: true,
  });
  await page.waitForLoadState("networkidle");
  await caughtByApp(
    page.getByRole("button", { name: t("auth.resetPassword.submit") }),
    secret,
    t("errors.validation.MISSING"),
  );
}

for (const [size, viewport] of Object.entries(sizes)) {
  for (const locale of ["en", "ar"] as const) {
    test.describe(`${size} ${locale}`, () => {
      test.use({ viewport, locale: locale === "ar" ? "ar-EG" : "en-US" });

      test("sign up, sign in and sign out, with their errors", async ({
        page,
      }) => {
        await recoveryErrors(page, locale);
        await signUpErrors(page, locale);
        const email = newEmail();
        clearRateLimits();
        await signUpAndVerify(page, locale, email, "Size User");
        await signInErrors(page, locale, email);
        await signIn(page, locale, email, password);
        await expect(page).toHaveURL(new RegExp(`/${locale}$`));
        await signOut(page, locale, "Size User");
        await page.goto(`/${locale}/runs`);
        await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
        await page.goto(`/${locale}`);
        await expect(page).toHaveURL(new RegExp(`/${locale}/welcome$`));
      });
    });
  }
}
