import { expect, test } from "@playwright/test";
import { violations } from "./support/a11y";
import { deleteFile } from "./support/delete-file";
import { steps } from "./support/flow";
import { translator } from "./support/messages";

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`a failed run says why, on a 320 px screen (${locale})`, async ({
    page,
  }) => {
    const go = steps(page, locale);
    await go.open();
    await go.upload();
    await go.describe();
    await go.draft();
    await go.review();
    // The run cannot read an input that is gone, so it fails.
    await deleteFile(page, "orders.csv");
    await page.setViewportSize({ width: 320, height: 700 });
    await page.getByRole("button", { name: t("runReview.approve") }).click();
    await page
      .getByRole("dialog", { name: t("runReview.confirmTitle") })
      .getByRole("button", { name: t("runReview.approve") })
      .click();
    await page.getByRole("link", { name: t("runReview.openRun") }).click();

    await expect(
      page.getByRole("heading", { name: t("runProgress.failure.title") }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(t("errors.run.NODE_FAILED"))).toBeVisible();
    await expect(
      page.getByText(t("errors.operation.FILE_INTEGRITY")),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
  });
}
