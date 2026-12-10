import path from "node:path";
import { expect, test, type Locator } from "@playwright/test";
import { steps } from "./support/flow";
import { closeVisited, viewports, visit, type Theme } from "./support/matrix";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { screens } from "./support/screens";

/** T10.1: the full wizard on three sizes × EN/AR × light/dark, and what a ZIP upload can do. */
const fixture = (name: string) =>
  path.join(import.meta.dirname, "fixtures", name);
const newRun = screens.find((screen) => screen.id === "new-run-upload")!;
const statuses = ["matched", "value_diff", "missing_left", "missing_right"];

test.describe.configure({ timeout: 120_000 });
// Drafts and runs are limited per user per hour, and the whole suite shares one user.
test.beforeEach(clearRateLimits);
test.afterEach(closeVisited);

const colorOf = (chip: Locator) =>
  chip.evaluate((element) => getComputedStyle(element).color);

for (const viewport of Object.keys(viewports) as (keyof typeof viewports)[]) {
  for (const locale of ["en", "ar"] as const) {
    for (const theme of ["light", "dark"] as Theme[]) {
      test(`the wizard ends in four statuses (${viewport} ${locale} ${theme})`, async ({
        browser,
      }) => {
        const t = translator(locale);
        const page = await visit(
          browser,
          newRun,
          { viewport, locale, theme },
          { review: "", finished: "", workflow: "" },
        );
        const go = steps(page, locale);
        await go.upload();
        await go.describe();
        await go.draft();
        await go.review();
        await go.approve();
        await go.results();

        await expect(page.getByRole("definition")).toHaveText([
          "2",
          "1",
          "1",
          "1",
        ]);
        const table = page.getByRole("table", { name: t("results.preview") });
        const colors: string[] = [];
        for (const status of statuses) {
          const chip = table
            .getByText(t(`results.statuses.${status}`), { exact: true })
            .first();
          await expect(chip).toBeVisible();
          colors.push(await colorOf(chip));
        }
        // design.md §3: both "missing" sides share a colour and differ by their text.
        const [matched, different, left, right] = colors;
        expect(new Set([matched, different, left]).size).toBe(3);
        expect(right).toBe(left);
        const text = await colorOf(page.getByRole("heading", { level: 1 }));
        expect(colors).not.toContain(text);
      });
    }
  }
}

/** A ZIP uploads, but nothing can read inside it yet, so Describe never offers it as an input. */
for (const locale of ["en", "ar"] as const) {
  test(`a ZIP is not offered as an input (${locale})`, async ({ page }) => {
    const t = translator(locale);
    const go = steps(page, locale);
    await go.open();
    await page
      .getByLabel(t("upload.browse"))
      .setInputFiles(
        ["orders-payments.zip", "orders.csv", "payments.csv"].map(fixture),
      );
    await expect(
      page.getByRole("listitem").filter({ hasText: "orders-payments.zip" }),
    ).toContainText(t("upload.ready", { type: "ZIP" }));
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: t("upload.ready", { type: "CSV" }) }),
    ).toHaveCount(2);
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await expect(page.getByText(t("describe.zipUnsupported"))).toBeVisible();
    await page
      .getByText(t("templates.reconcile.title"), { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: t("templates.reconcile.inputs.0") })
      .click();
    await expect(page.getByRole("option")).toHaveText([
      "orders.csv",
      "payments.csv",
    ]);
    await page.getByRole("option", { name: "orders.csv" }).click();
    await page
      .getByRole("combobox", { name: t("templates.reconcile.inputs.1") })
      .click();
    await page.getByRole("option", { name: "payments.csv" }).click();
    await go.draft();
  });
}
