import { expect, test, type Page } from "@playwright/test";
import { violations } from "./support/a11y";
import { steps } from "./support/flow";
import { translator } from "./support/messages";

/** Deletes the newest file of that name, as another tab would. */
async function deleteFile(page: Page, name: string) {
  await page.evaluate(async (name) => {
    const me = await (await fetch("/api/v1/auth/me")).json();
    const files = `/api/v1/workspaces/${me.memberships[0].id}/files`;
    const { items } = await (await fetch(files)).json();
    const file = items.find(
      (item: { display_name: string }) => item.display_name === name,
    );
    const csrf = /replora_csrf=([^;]+)/.exec(document.cookie)![1];
    const response = await fetch(`${files}/${file.id}`, {
      method: "DELETE",
      headers: { "X-CSRF-Token": csrf },
    });
    if (!response.ok) throw new Error(`delete: ${response.status}`);
  }, name);
}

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
