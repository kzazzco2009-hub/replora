import { expect, test, type Page } from "@playwright/test";
import {
  newEmail,
  password,
  signIn,
  signOut,
  signUpAndVerify,
} from "./support/auth";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { currentStep, totpAt, wrongCode } from "./support/totp";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** Turns two-step verification on in the settings and returns the setup key. */
async function enroll(page: Page, locale: Locale): Promise<string> {
  const t = translator(locale);
  await page.goto(`/${locale}/settings/security`);
  await page.getByRole("button", { name: t("security.enable") }).click();
  const secret = await page
    .getByRole("heading", { name: t("security.setupKey") })
    .locator("xpath=following-sibling::bdi[1]")
    .innerText();
  await page
    .getByLabel(t("auth.mfa.codeLabel"))
    .fill(totpAt(secret, currentStep()));
  await page.getByRole("button", { name: t("security.confirm") }).click();
  await expect(page.getByText(t("security.enabled"))).toBeVisible();
  return secret;
}

/** T9.5: the challenge and its error on phone, tablet and laptop. */
const sizes = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1280, height: 800 },
};

for (const [size, viewport] of Object.entries(sizes)) {
  for (const locale of ["en", "ar"] as const) {
    const t = translator(locale);

    test(`enroll, then a wrong code fails and a TOTP code signs in (${size} ${locale})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const email = newEmail();
      await signUpAndVerify(page, locale, email, "Mfa User");
      await signIn(page, locale, email, password);
      await expect(page).toHaveURL(new RegExp(`/${locale}$`));
      const secret = await enroll(page, locale);
      await signOut(page, locale, "Mfa User");

      await signIn(page, locale, email, password);
      await expect(page).toHaveURL(new RegExp(`/${locale}/mfa`));
      const code = page.getByLabel(t("auth.mfa.codeLabel"));
      const verify = page.getByRole("button", { name: t("auth.mfa.submit") });
      await code.fill(wrongCode(secret));
      await verify.click();
      await expect(
        page.getByText(t("errors.problem.MFA_CODE_INVALID")),
      ).toBeVisible();

      // The enrollment used this step's code; the next step's is accepted and unused.
      await code.fill(totpAt(secret, currentStep() + 1));
      await verify.click();
      await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    });
  }
}
