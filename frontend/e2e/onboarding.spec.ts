import { expect, test } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { steps } from "./support/flow";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/**
 * T10.11: a new user runs the sample files; a dismissed card stays hidden and can be brought
 * back. There is no Help screen: the way back is Settings → Getting started (P10.9).
 */
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 120_000 });
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  test(`the sample run, dismissal and reopening (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    const email = newEmail();
    await signUpAndVerify(page, locale, email, "New User");
    await signIn(page, locale, email, password);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));

    const card = page.getByRole("region", { name: t("onboarding.heading") });
    const tryIt = card.getByRole("button", { name: t("onboarding.tryIt") });
    const dismiss = card.getByRole("button", { name: t("onboarding.dismiss") });
    const tour = page.getByRole("button", {
      name: t("onboarding.takeTheTour"),
    });
    const reopen = async () => {
      await page.goto(`/${locale}/settings`);
      await page
        .getByRole("button", { name: t("settings.showGettingStarted") })
        .click();
      await expect(page).toHaveURL(new RegExp(`/${locale}$`));
      await expect(card).toBeVisible();
    };

    await expect(tryIt).toBeVisible();
    await dismiss.click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(tour).toBeVisible();
    await expect(card).toHaveCount(0);

    await reopen();
    await tryIt.click();
    await expect(page).toHaveURL(/\/new-run\?sampleFileIds=/);
    await page
      .getByText(t("templates.reconcile.title"), { exact: true })
      .click();
    for (const [index, name] of ["orders.csv", "payments.json"].entries()) {
      await page
        .getByRole("combobox", {
          name: t(`templates.reconcile.inputs.${index}`),
        })
        .click();
      await page.getByRole("option", { name }).click();
    }
    const go = steps(page, locale);
    await go.draft();
    await go.review();
    await go.approve();
    await go.results();
    await expect(page.getByRole("definition")).toHaveText(["1", "1", "1", "1"]);

    // Reopened from Settings, the card stays on Home even with a run, until dismissed again.
    await page.goto(`/${locale}`);
    await dismiss.click();
    await expect(card).toHaveCount(0);
    await page.reload();
    const runs = page.getByRole("region", { name: t("home.recentRuns") });
    await expect(runs.getByRole("listitem")).toHaveCount(1);
    await expect(card).toHaveCount(0);
    await expect(tour).toHaveCount(0);

    await reopen();
    await page.reload();
    await expect(card).toBeVisible();
  });
}
