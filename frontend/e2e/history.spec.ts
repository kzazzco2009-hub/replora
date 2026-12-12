import { expect, test, type Page } from "@playwright/test";
import { steps } from "./support/flow";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/**
 * T10.8: browser back/forward and refresh in the new-run wizard. The step is in `?step=` and
 * the ids are saved for the tab, so Upload, Describe and the created draft all come back.
 */
test.describe.configure({ timeout: 120_000 });
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  test.describe(locale, () => {
    const t = translator(locale);
    const next = (page: Page) =>
      page.getByRole("button", { name: t("newRunWizard.next") });
    const row = (page: Page, name: string) =>
      page.getByRole("listitem").filter({ hasText: name });
    const created = (page: Page) =>
      page.getByRole("heading", { name: t("describe.draftCreatedHeading") });

    /** The wizard as it first opens: step 1, no files, nothing to continue with. */
    async function expectEmptyUpload(page: Page) {
      await expect(page).toHaveURL(
        new RegExp(`/${locale}/new-run\\?step=upload$`),
      );
      await expect(page.locator('[aria-current="step"]')).toContainText(
        t("newRunWizard.stepUpload"),
      );
      await expect(row(page, "orders.csv")).toHaveCount(0);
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
      await expect(row(page, "orders.csv")).toBeVisible();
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
      await expect(row(page, "orders.csv")).toBeVisible();
      await next(page).click();
      await expectChoices(page);
    });

    test("a refresh on Describe keeps the wizard", async ({ page }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      await page.reload();
      await expectChoices(page);
      await go.draft();
    });

    test("a refresh after the draft is created leads back to it", async ({
      page,
    }) => {
      const go = await fromHome(page, locale);
      await go.upload();
      await go.describe();
      const posted = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          new URL(response.url()).pathname.endsWith("/drafts"),
      );
      await go.draft();
      // The screen no longer shows the draft's id (P11 C-13): take it from the API.
      const { id } = await (await posted).json();
      const fetched = page.waitForResponse(
        (response) =>
          response.request().method() === "GET" &&
          response.url().includes(`/drafts/${id}`),
      );
      await page.reload();
      await expect(created(page)).toBeVisible();
      await fetched;
      await go.review();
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
