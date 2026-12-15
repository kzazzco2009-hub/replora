import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { translator, type Locale } from "./support/messages";

// T10.6: a 100k-row result, server-paged at 100 rows.
const ROWS = 100_000;
const PAGE = 100;
const NEEDLE = "O-0099999";
test.describe.configure({ timeout: 600_000 });

const orderId = (row: number) => `O-${String(row).padStart(7, "0")}`;

function writeCsv(file: string, amount: string) {
  const lines = ["order_id,amount"];
  for (let row = 1; row <= ROWS; row += 1) {
    lines.push(`${orderId(row)},${amount}`);
  }
  writeFileSync(file, `${lines.join("\n")}\n`);
}

/** Uploads, reconciles and approves two large files; returns the run's id. */
async function runReconciliation(page: Page, files: [string, string]) {
  const t = translator("en");
  await page.goto("/en/new-run");
  await page.getByLabel(t("upload.browse")).setInputFiles(files);
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: t("upload.ready", { type: "CSV" }) }),
  ).toHaveCount(2, { timeout: 120_000 });
  await page.getByRole("button", { name: t("newRunWizard.next") }).click();

  await page.getByText(t("templates.reconcile.title"), { exact: true }).click();
  for (const [index, name] of ["orders.csv", "payments.csv"].entries()) {
    await page
      .getByRole("combobox", { name: t(`templates.reconcile.inputs.${index}`) })
      .click();
    await page.getByRole("option", { name }).click();
  }
  await page.getByRole("button", { name: t("describe.createDraft") }).click();
  await page
    .getByRole("button", { name: t("describe.review") })
    .click({ timeout: 120_000 });
  await page
    .getByRole("button", { name: t("runReview.approve") })
    .click({ timeout: 120_000 });
  await page
    .getByRole("dialog", { name: t("runReview.confirmTitle") })
    .getByRole("button", { name: t("runReview.approve") })
    .click();
  await page.getByRole("link", { name: t("runReview.openRun") }).click();
  await expect(page.getByText(t("runProgress.outcome.succeeded"))).toBeVisible({
    timeout: 300_000,
  });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/**
 * Times `action` until the table's first body row contains `text`, checked every
 * frame: `expect` retries up to 500 ms apart, too coarse for a 1 s budget.
 * Also returns how long the preview request itself took.
 */
async function timed(page: Page, action: () => Promise<void>, text: string) {
  const answered = page.waitForResponse((response) =>
    response.url().includes("/preview?"),
  );
  const start = Date.now();
  await action();
  await page.waitForFunction(
    (wanted) =>
      [...document.querySelectorAll("tbody tr:first-child > *")].some(
        (cell) => cell.textContent === wanted,
      ),
    text,
    { polling: "raf", timeout: 30_000 },
  );
  const shown = Date.now() - start;
  const { responseEnd } = (await answered).request().timing();
  return { shown, api: Math.round(responseEnd) };
}

function record(type: string, { shown, api }: { shown: number; api: number }) {
  test.info().annotations.push({
    type,
    description: `${shown} ms on screen, ${api} ms request`,
  });
}

async function checkResults(page: Page, locale: Locale, runId: string) {
  const t = translator(locale);
  await page.goto(`/${locale}/runs/${runId}/results`);
  const table = page.getByRole("region", { name: t("results.preview") });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(PAGE, { timeout: 60_000 });
  const row = (number: number) =>
    table.getByRole("rowheader", { name: String(number), exact: true });

  const paging = await timed(
    page,
    () => page.getByRole("button", { name: t("results.next") }).click(),
    orderId(PAGE + 1),
  );
  await expect(rows).toHaveCount(PAGE);
  record(`next page ${locale}`, paging);
  expect(paging.shown).toBeLessThan(1000);

  // Header and first column stay put while the table scrolls both ways. The
  // header starts below the caption, then sticks to the top of the container.
  const header = table.getByRole("columnheader").first();
  const second = table.getByRole("columnheader").nth(1);
  const first = row(PAGE + 1);
  const firstAt = (await first.boundingBox())!;
  const secondAt = (await second.boundingBox())!;
  // Columns run in the reading direction.
  const startAt = (await header.boundingBox())!;
  if (locale === "ar") expect(startAt.x).toBeGreaterThan(secondAt.x);
  else expect(startAt.x).toBeLessThan(secondAt.x);
  await table.evaluate((element, rtl) => {
    element.scrollTop = 200;
    element.scrollLeft = rtl ? -200 : 200;
  }, locale === "ar");
  const container = (await table.boundingBox())!;
  const headerAt = (await header.boundingBox())!;
  expect(Math.abs(headerAt.y - container.y)).toBeLessThan(2);
  expect((await first.boundingBox())!.x).toBeCloseTo(firstAt.x, 0);
  expect((await second.boundingBox())!.x).not.toBeCloseTo(secondAt.x, 0);

  const search = page.getByRole("searchbox", { name: t("results.search") });
  const searching = await timed(page, () => search.fill(NEEDLE), NEEDLE);
  await expect(rows).toHaveCount(1);
  record(`search ${locale}`, searching);
  expect(searching.shown).toBeLessThan(1000);
}

test("a 100k-row result pages and searches in under a second", async ({
  page,
}, info) => {
  // A narrow window, so the table has something to scroll sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  const files: [string, string] = [
    info.outputPath("orders.csv"),
    info.outputPath("payments.csv"),
  ];
  writeCsv(files[0], "10.00");
  writeCsv(files[1], "10.00");

  const runId = await runReconciliation(page, files);
  for (const locale of ["en", "ar"] as const) {
    await checkResults(page, locale, runId);
  }
});

test.afterEach(({}, info) => {
  console.log(info.annotations.map((a) => `${a.type}: ${a.description}`));
});
