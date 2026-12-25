import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { violations } from "./support/a11y";
import { steps } from "./support/flow";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { makeSchedulesDue } from "./support/schedules";

/** O2.5: a saved workflow runs by itself on a newly uploaded file. */
test.describe.configure({ timeout: 180_000 });
test.beforeEach(clearRateLimits);

const orders = readFileSync(
  path.join(import.meta.dirname, "fixtures", "orders.csv"),
);
const csv = (name: string) => ({ name, mimeType: "text/csv", buffer: orders });

async function upload(page: Page, locale: "en" | "ar", name: string) {
  const t = translator(locale);
  await page.getByLabel(t("upload.browse")).setInputFiles(csv(name));
  await expect(
    page.getByRole("listitem").filter({ hasText: name }),
  ).toContainText(t("upload.ready", { type: "CSV" }));
}

for (const [locale, viewport] of [
  ["en", { width: 1280, height: 800 }],
  ["ar", { width: 390, height: 844 }],
] as const) {
  test(`a scheduled run starts by itself on the new file (${locale})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const t = translator(locale);
    const go = steps(page, locale);
    const name = `sales-${locale}`;
    await go.open();
    await upload(page, locale, `${name} 1.csv`);
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page.getByText(t("templates.clean.title"), { exact: true }).click();
    await page
      .getByRole("combobox", { name: t("templates.clean.inputs.0") })
      .click();
    await page.getByRole("option", { name: `${name} 1.csv` }).click();
    await go.draft();
    await page.getByRole("button", { name: t("saveWorkflow.action") }).click();
    const saving = page.getByRole("dialog", { name: t("saveWorkflow.title") });
    await saving.getByLabel(t("saveWorkflow.name")).fill(name);
    await saving.getByRole("button", { name: t("saveWorkflow.save") }).click();
    await saving
      .getByRole("link", { name: t("saveWorkflow.openWorkflow") })
      .click();

    await page.getByRole("button", { name: t("schedule.set") }).click();
    const dialog = page.getByRole("dialog", { name: t("schedule.title") });
    // The name of the first file gives the pattern.
    await expect(dialog.getByRole("textbox")).toHaveValue(`${name}*.csv`);
    for (const day of await dialog
      .getByRole("group", { name: t("schedule.days") })
      .getByRole("checkbox")
      .all())
      await day.check();
    await expect(
      dialog.getByText(t("operations.clean_text.title")),
    ).toBeVisible();
    await dialog.getByRole("checkbox", { name: t("schedule.approve") }).check();
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: t("schedule.save") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(`${name}*.csv`)).toBeVisible();
    // It was stored. Also, axe crashes Playwright's Firefox right after the dialog closes.
    await page.reload();
    await expect(page.getByText(`${name}*.csv`)).toBeVisible();
    expect(await violations(page)).toEqual([]);
    const workflow = page.url();

    await go.open();
    await upload(page, locale, `${name} 2.csv`);
    makeSchedulesDue();
    await expect(async () => {
      await page.goto(workflow);
      await expect(page.getByText(t("schedule.outcomes.started"))).toBeVisible({
        timeout: 5_000,
      });
    }).toPass({ timeout: 90_000 });
    await page.getByRole("link", { name: t("schedule.openRun") }).click();
    await expect(
      page
        .getByRole("table", { name: t("results.preview") })
        .or(page.getByRole("link", { name: t("runProgress.viewResults") }))
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  });
}
