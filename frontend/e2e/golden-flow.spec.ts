import { statSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { translator, type Locale } from "./support/messages";

const fixture = (name: string) =>
  path.join(import.meta.dirname, "fixtures", name);
const statuses = ["matched", "value_diff", "missing_left", "missing_right"];

/** Upload two CSVs, pick the template, review, approve, and open the finished run's results. */
async function reachResults(page: Page, locale: Locale) {
  const t = translator(locale);
  await page.goto(`/${locale}/new-run`);
  await expect(page.locator("html")).toHaveAttribute(
    "dir",
    locale === "ar" ? "rtl" : "ltr",
  );

  await page
    .getByLabel(t("upload.browse"))
    .setInputFiles([fixture("orders.csv"), fixture("payments.csv")]);
  for (const name of ["orders.csv", "payments.csv"]) {
    await expect(
      page.getByRole("listitem").filter({ hasText: name }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
  }
  await page.getByRole("button", { name: t("newRunWizard.next") }).click();

  // The radio is visually hidden (sr-only) under its label, so click the label as a user does.
  const template = t("templates.reconcile.title");
  await page.getByText(template, { exact: true }).click();
  await expect(page.getByRole("radio", { name: template })).toBeChecked();
  for (const [index, name] of ["orders.csv", "payments.csv"].entries()) {
    await page
      .getByRole("combobox", { name: t(`templates.reconcile.inputs.${index}`) })
      .click();
    await page.getByRole("option", { name }).click();
  }
  await page.getByRole("button", { name: t("describe.createDraft") }).click();
  await expect(
    page.getByRole("heading", { name: t("describe.draftCreatedHeading") }),
  ).toBeVisible();
  await page.getByRole("button", { name: t("describe.review") }).click();

  await expect(
    page.getByRole("heading", { name: t("runReview.heading") }),
  ).toBeVisible();
  await page.getByRole("button", { name: t("runReview.approve") }).click();
  await page
    .getByRole("dialog", { name: t("runReview.confirmTitle") })
    .getByRole("button", { name: t("runReview.approve") })
    .click();
  await page.getByRole("link", { name: t("runReview.openRun") }).click();

  await expect(page.getByText(t("runProgress.outcome.succeeded"))).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("link", { name: t("runProgress.viewResults") }).click();
  await expect(
    page.getByRole("heading", { name: t("results.heading") }),
  ).toBeVisible();
}

for (const locale of ["en", "ar"] as const) {
  test(`golden flow to the results and a download (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    await reachResults(page, locale);

    for (const status of statuses) {
      await expect(
        page
          .getByRole("term")
          .filter({ hasText: t(`results.statuses.${status}`) }),
      ).toBeVisible();
    }
    await expect(page.getByRole("definition")).toHaveText(["2", "1", "1", "1"]);

    const download = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: t("results.downloadFile", { filename: "report.csv" }),
      })
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("report.csv");
    expect(statSync(await file.path()).size).toBeGreaterThan(0);
  });
}

// Known frontend bug, see ~/replora-reports/p10-8-findings.md (F1): `isTabular` needs
// `row_count`, which the real API leaves null, so the preview never shows. Remove `test.fail`
// when it is fixed (this test then fails as "unexpectedly passed").
test("results show the preview table (en)", async ({ page }) => {
  test.fail(true, "F1: no preview for an output whose row_count is null");
  const t = translator("en");
  await reachResults(page, "en");

  const table = page.getByRole("table", { name: t("results.preview") });
  for (const status of statuses) {
    await expect(table).toContainText(t(`results.statuses.${status}`));
  }
  await expect(table.getByRole("row", { name: /O-2/ })).toBeVisible();
});
