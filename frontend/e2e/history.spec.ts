import { expect, test, type Page } from "@playwright/test";
import { steps } from "./support/flow";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/**
 * T10.8: browser back/forward and refresh in the new-run wizard. The step is in `?step=`, so
 * back and forward move inside the wizard; a refresh still loses it, as the findings below pin.
 */
test.describe.configure({ timeout: 120_000 });
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  test.describe(locale, () => {
    const t = translator(locale);
    const next = (page: Page) =>
      page.getByRole("button", { name: t("newRunWizard.next") });

    /** The wizard as it first opens: step 1, no files, nothing to continue with. */
    async function expectEmptyUpload(page: Page) {
      await expect(page).toHaveURL(
        new RegExp(`/${locale}/new-run\\?step=upload$`),
      );
      await expect(page.locator('[aria-current="step"]')).toContainText(
        t("newRunWizard.stepUpload"),
      );
      await expect(
        page.getByRole("listitem").filter({ hasText: "orders.csv" }),
      ).toHaveCount(0);
      await expect(next(page)).toBeDisabled();
    }

    /** Describe with the template and both files still chosen. */
    async function expectChoices(page: Page) {
      await expect(page).toHaveURL(/\?step=describe$/);
      await expect(
        page.getByRole("radio", { name: t("templates.reconcile.title") }),
      ).toBeChecked();
      for (const [index, name] of ["orders.csv", "payments.csv"].entries()) {
        await expect(
          page.getByRole("combobox", {
            name: t(`templates.reconcile.inputs.${index}`),
          }),
        ).toContainText(name);
      }
    }

    /** Home, then into the wizard by its link, so there is an in-app page to go back to. */
    async function fromHome(page: Page, locale: Locale) {
      await page.goto(`/${locale}`);
      await page
        .getByRole("link", { name: t("home.newReconciliation") })
        .click();
      await expect(next(page)).toBeVisible();
      return steps(page, locale);
    }

    test("back and forward move between Upload and Describe", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await page.goBack();
      await expect(page).toHaveURL(/\?step=upload$/);
      await expect(
        page.getByRole("listitem").filter({ hasText: "orders.csv" }),
      ).toBeVisible();
      await page.goForward();
      await expectChoices(page);
    });

    test("the wizard's own Back keeps the files and the choices", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await page.getByRole("button", { name: t("describe.back") }).click();
      await expect(
        page.getByRole("listitem").filter({ hasText: "orders.csv" }),
      ).toBeVisible();
      await next(page).click();
      await expectChoices(page);
    });

    test("a refresh on Describe loses the wizard, not the uploaded files", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await page.reload();
      await expectEmptyUpload(page);
      await page.goto(`/${locale}/files`);
      await expect(
        page.getByRole("rowheader", { name: "orders.csv" }).first(),
      ).toBeVisible();
    });

    test("a refresh after the draft is created loses the way to it", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await go.draft();
      await page.reload();
      await expectEmptyUpload(page);
      await expect(
        page.getByRole("heading", { name: t("describe.draftCreatedHeading") }),
      ).toHaveCount(0);
    });

    test("from Review on, refresh, back and forward keep the run", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await go.draft();
      await go.review();
      const review = page.url();
      const heading = page.getByRole("heading", {
        name: t("runReview.heading"),
      });
      const approve = page.getByRole("button", {
        name: t("runReview.approve"),
      });

      await page.reload();
      await expect(approve).toBeVisible();
      await page.goBack();
      await expectEmptyUpload(page);
      await page.goForward();
      await expect(page).toHaveURL(review);
      await expect(heading).toBeVisible();

      await go.approve();
      const run = page.url();
      await page.reload();
      await expect(
        page.getByText(t("runProgress.outcome.succeeded")),
      ).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(review);
      await page.goForward();
      await expect(page).toHaveURL(run);
      await expect(
        page.getByText(t("runProgress.outcome.succeeded")),
      ).toBeVisible();
    });
  });
}
