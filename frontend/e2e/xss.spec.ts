import { expect, test, type Page } from "@playwright/test";
import { steps } from "./support/flow";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/** S-60: user text with markup in it shows as text and runs nothing. */
const IMG = '<img src=x onerror="window.__xss=1">';
const SCRIPT = "<script>window.__xss=1</script>";
// The key column's header; the planner picks it as the key because of the "id" word.
const KEY = `${IMG} id`;

const quote = (cell: string) => `"${cell.replaceAll('"', '""')}"`;
const csv = (name: string, rows: string[][]) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(
    rows.map((row) => row.map(quote).join(",")).join("\n") + "\n",
  ),
});

async function expectNothingRan(page: Page) {
  expect(
    await page.evaluate(() => ({
      ran: "__xss" in window,
      images: document.querySelectorAll('img[src="x"]').length,
      scripts: [...document.scripts].filter(
        (script) => script.textContent === "window.__xss=1",
      ).length,
    })),
  ).toEqual({ ran: false, images: 0, scripts: 0 });
}

/** Waits for the payload to be on screen as text, then checks nothing came of it. */
async function expectInert(page: Page, text: string) {
  await expect(
    page.getByText(text).filter({ visible: true }).first(),
  ).toBeVisible();
  await expectNothingRan(page);
}

for (const locale of ["en", "ar"] as Locale[]) {
  test(`markup in file names, cells, headers and a workflow name stays text (${locale})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    clearRateLimits();
    const t = translator(locale);
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });

    // A file name cannot hold "/", so it carries the image payload only.
    const orders = csv(`${IMG}-${locale}.csv`, [
      [KEY, "amount"],
      [SCRIPT, "10.00"],
      ["O-2", "20.00"],
    ]);
    const payments = csv(`payments-xss-${locale}.csv`, [
      [KEY, "amount"],
      [SCRIPT, "10.00"],
      ["O-2", "25.00"],
    ]);
    const renamed = csv(`renamed-xss-${locale}.csv`, [
      [KEY, SCRIPT],
      ["O-2", "20.00"],
    ]);

    const go = steps(page, locale);
    await go.open();
    const files = [orders, payments, renamed];
    await page.getByLabel(t("upload.browse")).setInputFiles(files);
    for (const { name } of files) {
      await expect(
        page.getByRole("listitem").filter({ hasText: name }),
      ).toContainText(t("upload.ready", { type: "CSV" }));
    }
    await expectInert(page, orders.name);

    await page.getByRole("button", { name: t("newRunWizard.next") }).click();
    await page
      .getByText(t("templates.reconcile.title"), { exact: true })
      .click();
    for (const [index, { name }] of [orders, payments].entries()) {
      await page
        .getByRole("combobox", {
          name: t(`templates.reconcile.inputs.${index}`),
        })
        .click();
      await page.getByRole("option", { name, exact: true }).click();
    }
    await go.draft();
    await expectInert(page, orders.name);

    const workflow = `${IMG} ${SCRIPT} ${locale}`;
    await page.getByRole("button", { name: t("saveWorkflow.action") }).click();
    const save = page.getByRole("dialog", { name: t("saveWorkflow.title") });
    await save.getByLabel(t("saveWorkflow.name")).fill(workflow);
    await save.getByRole("button", { name: t("saveWorkflow.save") }).click();
    const href = await save
      .getByRole("link", { name: t("saveWorkflow.openWorkflow") })
      .getAttribute("href");
    await expectInert(page, workflow);
    await page.keyboard.press("Escape");

    // Cells and the header in the results table, then the row's lineage panel.
    await go.review();
    await go.approve();
    await go.results();
    await expectInert(page, SCRIPT);
    await expect(
      page.getByRole("columnheader", { name: KEY }).first(),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: t("results.lineage.openRow", { row: "1" }),
      })
      .click();
    await expect(
      page.getByRole("heading", { name: t("results.lineage.sources") }),
    ).toBeVisible();
    // The panel shows ids and row numbers only, never a cell or a header.
    await expectNothingRan(page);
    await page.keyboard.press("Escape");

    await page.goto(`/${locale}/files`);
    await expectInert(page, orders.name);
    await page.goto(`/${locale}/workflows`);
    await expectInert(page, workflow);
    await page.goto(href!.replace(/^\/\w+\//, `/${locale}/`));
    await expectInert(page, workflow);

    // The drift summary and the mapping editor list the new file's headers.
    await page.getByRole("button", { name: t("runAgain.action") }).click();
    const replay = page.getByRole("dialog", { name: t("runAgain.title") });
    for (const [index, { name }] of [orders, renamed].entries()) {
      await replay.getByRole("combobox").nth(index).click();
      await page.getByRole("option", { name, exact: true }).click();
    }
    await replay.getByRole("button", { name: t("runAgain.check") }).click();
    await expect(
      replay.getByRole("heading", { name: t("mapping.title") }),
    ).toBeVisible();
    await expectInert(page, SCRIPT);

    expect(dialogs).toEqual([]);
  });
}
