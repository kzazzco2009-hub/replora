import { statSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { translator, type Locale } from "./support/messages";

const fixture = (name: string) =>
  path.join(import.meta.dirname, "fixtures", name);

// Longer than the 60 s wait for SUCCEEDED, so a slow run fails that assertion, not a generic timeout.
test.describe.configure({ timeout: 120_000 });

const statuses = ["matched", "value_diff", "missing_left", "missing_right"];
/** A row missing on one side names that side's file. */
const sideFile = (status: string) => ({
  file: status === "missing_left" ? "orders.csv" : "payments.csv",
});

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

  await expect(page.getByText(t("runProgress.outcome.succeeded"))).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page
      .getByRole("list", { name: t("runReview.pipeline") })
      .getByRole("heading"),
  ).toHaveText(
    ["parse_csv", "parse_csv", "compare", "report_csv"].map((id) =>
      t(`operations.${id}.title`),
    ),
  );
  await page.getByRole("link", { name: t("runProgress.viewResults") }).click();
  await expect(
    page.getByRole("heading", { name: t("results.heading") }),
  ).toBeVisible();
}

for (const locale of ["en", "ar"] as const) {
  test(`golden flow to the results preview and a download (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    await reachResults(page, locale);

    for (const status of statuses) {
      await expect(
        page.getByRole("term").filter({
          hasText: t(`results.statuses.${status}`, sideFile(status)),
        }),
      ).toBeVisible();
    }
    await expect(page.getByRole("definition")).toHaveText(["2", "1", "1", "1"]);

    const table = page.getByRole("table", { name: t("results.preview") });
    for (const status of statuses) {
      const label = t(`results.statuses.${status}`, sideFile(status));
      const chip = table.getByText(label, { exact: true }).first();
      // One line of text: a squeezed column once broke the labels letter by letter.
      expect((await chip.boundingBox())!.height).toBeLessThan(50);
    }
    await expect(table.getByRole("row", { name: /O-2/ })).toBeVisible();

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
