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
/** A row missing on one side names that side's file. */
const sideFile = (status: string) => ({
  file: status === "missing_left" ? "orders.csv" : "payments.csv",
});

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
            .getByText(t(`results.statuses.${status}`, sideFile(status)), {
              exact: true,
            })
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

/** A ZIP is an input like any file: its tables are read as one (ops_step2_design.md). */
for (const locale of ["en", "ar"] as const) {
  test(`a ZIP of two tables runs to its results (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    const go = steps(page, locale);
    await go.open();
    await page
      .getByLabel(t("upload.browse"))
      .setInputFiles(fixture("orders-payments.zip"));
    await expect(
      page.getByRole("listitem").filter({ hasText: "orders-payments.zip" }),
    ).toContainText(t("upload.ready", { type: "ZIP" }));
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page
      .getByText(t("templates.extract_table.title"), { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: t("templates.extract_table.inputs.0") })
      .click();
    await page.getByRole("option", { name: "orders-payments.zip" }).click();
    await go.draft();
    await expect(
      page.getByText(t("plans.extract_table", { file: "orders-payments.zip" })),
    ).toBeVisible();
    await go.review();
    await go.approve();
    await go.results();
    // Both files' rows, as one table.
    const table = page.getByRole("table", { name: t("results.preview") });
    await expect(table.getByRole("row")).toHaveCount(9);
    for (const [index, cells] of [
      ["O-1", "10.00"],
      ["O-2", "20.00"],
      ["O-3", "30.00"],
      ["O-4", "40.00"],
      ["O-1", "10.00"],
      ["O-2", "25.00"],
      ["O-3", "30.00"],
      ["O-5", "50.00"],
    ].entries()) {
      const row = table.getByRole("row").nth(index + 1);
      for (const cell of cells) await expect(row).toContainText(cell);
    }
  });
}

/** Operations v2 Step 1: one everyday step on one file, with its settings filled in the form. */
for (const { locale, viewport } of [
  { locale: "en", viewport: { width: 1366, height: 768 } },
  { locale: "ar", viewport: { width: 390, height: 844 } },
] as const) {
  test(`rows above an amount are kept (${locale})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const t = translator(locale);
    const go = steps(page, locale);
    const pick = async (label: string, option: string) => {
      await page.getByRole("combobox", { name: label, exact: true }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    const fields = "describe.params.fields";
    const save = page.getByRole("button", { name: t("describe.params.save") });

    await go.open();
    await page
      .getByLabel(t("upload.browse"))
      .setInputFiles(fixture("orders.csv"));
    await expect(
      page.getByRole("listitem").filter({ hasText: "orders.csv" }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page.getByText(t("templates.filter.title"), { exact: true }).click();
    await pick(t("templates.filter.inputs.0"), "orders.csv");
    await go.draft();

    await pick(t(`${fields}.column`), "amount");
    await pick(t(`${fields}.test`), t("describe.params.options.greater"));
    await page
      .getByRole("textbox", { name: t(`${fields}.filter_rows_value`) })
      .fill("9");
    await expect(
      page.getByText(t("describe.params.orderedText")),
    ).toBeVisible();
    await expect(save).toBeDisabled();
    await pick(t(`${fields}.as`), t("describe.params.options.number"));
    await save.click();
    await expect(page.getByText(t("describe.params.saved"))).toBeVisible();

    await go.review();
    await go.approve();
    await go.results();
    // As text, 9 would beat every one of these amounts and nothing would be left.
    const table = page.getByRole("table", { name: t("results.preview") });
    await expect(table.getByRole("row")).toHaveCount(5);
  });
}

for (const { locale, viewport } of [
  { locale: "en", viewport: { width: 1366, height: 768 } },
  { locale: "ar", viewport: { width: 390, height: 844 } },
] as const) {
  test(`a lookup brings a column and names both files (${locale})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const t = translator(locale);
    const go = steps(page, locale);
    const files = {
      "sales.csv": "order,customer\nO-1,C2\nO-2,C1\nO-3,C2\n",
      "customers.csv": "customer,city\nC1,Cairo\nC2,Giza\n",
    };

    await go.open();
    await page.getByLabel(t("upload.browse")).setInputFiles(
      Object.entries(files).map(([name, text]) => ({
        name,
        mimeType: "text/csv",
        buffer: Buffer.from(text),
      })),
    );
    for (const name of Object.keys(files)) {
      await expect(
        page.getByRole("listitem").filter({ hasText: name }),
      ).toContainText(t("upload.ready", { type: "CSV" }));
    }
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page.getByText(t("templates.lookup.title"), { exact: true }).click();
    for (const [index, name] of Object.keys(files).entries()) {
      await page
        .getByRole("combobox", { name: t(`templates.lookup.inputs.${index}`) })
        .click();
      await page.getByRole("option", { name }).click();
    }
    await go.draft();

    // Only the second file's columns can be added.
    const add = page.getByRole("group", {
      name: t("describe.params.fields.lookup_columns_columns"),
    });
    await expect(add.getByRole("checkbox")).toHaveCount(2);
    await add.getByRole("checkbox", { name: "city" }).check();
    await page.getByRole("button", { name: t("describe.params.save") }).click();
    await expect(page.getByText(t("describe.params.saved"))).toBeVisible();

    await go.review();
    await go.approve();
    await go.results();
    const table = page.getByRole("table", { name: t("results.preview") });
    await expect(table.getByRole("row").nth(1)).toContainText("Giza");
    await table
      .getByRole("button", { name: t("results.lineage.openRow", { row: "1" }) })
      .click();
    const sheet = page.getByRole("dialog", {
      name: t("results.lineage.title"),
    });
    await expect(sheet.getByText("sales.csv")).toBeVisible();
    await expect(sheet.getByText("customers.csv")).toBeVisible();
  });
}

for (const { locale, viewport } of [
  { locale: "en", viewport: { width: 1366, height: 768 } },
  { locale: "ar", viewport: { width: 390, height: 844 } },
] as const) {
  test(`a formula makes a new column (${locale})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const t = translator(locale);
    const go = steps(page, locale);
    const params = "describe.params";
    const field = (name: string) =>
      page.getByRole("textbox", { name: t(`${params}.fields.${name}`) });
    const save = page.getByRole("button", { name: t(`${params}.save`) });

    await go.open();
    await page
      .getByLabel(t("upload.browse"))
      .setInputFiles(fixture("orders.csv"));
    await expect(
      page.getByRole("listitem").filter({ hasText: "orders.csv" }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page
      .getByText(t("templates.calculate.title"), { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: t("templates.calculate.inputs.0") })
      .click();
    await page.getByRole("option", { name: "orders.csv" }).click();
    await go.draft();

    await field("compute_column_into").fill("with VAT");
    await field("formula").fill("[amount] *");
    await save.click();
    await expect(page.getByText(t(`${params}.formulaInvalid`))).toBeVisible();
    await field("formula").fill("[amount] * 1.14");
    await save.click();
    await expect(page.getByText(t(`${params}.saved`))).toBeVisible();

    await go.review();
    // What is approved can be read first.
    await page
      .getByRole("button", { name: t("operations.compute_column.title") })
      .click();
    const step = page.getByRole("dialog");
    await expect(step.getByText("[amount] * 1.14")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(step).toHaveCount(0);
    await go.approve();
    await go.results();
    const table = page.getByRole("table", { name: t("results.preview") });
    await expect(table.getByRole("row").nth(1)).toContainText("11.4");
  });

  test(`a step added to a plan runs with it (${locale})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const t = translator(locale);
    const go = steps(page, locale);
    const params = "describe.params";
    const field = (name: string) =>
      page.getByRole("textbox", { name: t(`${params}.fields.${name}`) });
    const save = page.getByRole("button", { name: t(`${params}.save`) });

    await go.open();
    await page
      .getByLabel(t("upload.browse"))
      .setInputFiles(fixture("orders.csv"));
    await expect(
      page.getByRole("listitem").filter({ hasText: "orders.csv" }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page
      .getByText(t("templates.calculate.title"), { exact: true })
      .click();
    await page
      .getByRole("combobox", { name: t("templates.calculate.inputs.0") })
      .click();
    await page.getByRole("option", { name: "orders.csv" }).click();
    await go.draft();

    await field("compute_column_into").fill("with VAT");
    await field("formula").fill("[amount] * 1.14");
    await page
      .getByRole("combobox", { name: t("describe.steps.step") })
      .click();
    await page
      .getByRole("option", { name: t("operations.sort_rows.title") })
      .click();
    await page
      .getByRole("button", { name: t("describe.steps.addButton") })
      .click();
    // The new step has the focus, and offers the column the formula makes.
    const added = page.locator("#step-added_1");
    await expect(added).toBeFocused();
    for (const name of ["by", "numbers", "descending"]) {
      await added
        .getByRole("group", {
          name: t(`${params}.fields.${name}`),
          exact: true,
        })
        .getByRole("checkbox", { name: "with VAT" })
        .check();
    }
    await save.click();
    await expect(page.getByText(t(`${params}.saved`))).toBeVisible();

    await go.review();
    await go.approve();
    await go.results();
    const table = page.getByRole("table", { name: t("results.preview") });
    const amounts = await table.locator("tbody tr").allInnerTexts();
    const last = amounts.map((row) => Number(row.trim().split(/\s+/).at(-1)));
    expect(last).toEqual([...last].sort((a, b) => b - a));
  });
}
