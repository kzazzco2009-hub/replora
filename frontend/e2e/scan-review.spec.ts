import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { missingFocusIndicator, violations } from "./support/a11y";
import { steps } from "./support/flow";
import { closeVisited, visit, type Combo } from "./support/matrix";
import { translator } from "./support/messages";
import { authStatePath, backendDir } from "./support/run-dir";
import type { Screen } from "./support/screens";

/** P16.4: an Arabic scan stops for review, with its page beside the text that was read. */
const invoice = path.join(backendDir, "tests/fixtures/ocr/ar_invoice.jpg");
const noSeed = { review: "", finished: "", workflow: "" };
let review = "";

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.afterEach(closeVisited);

async function stoppedRun(browser: Browser) {
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    storageState: authStatePath(),
  });
  const page = await context.newPage();
  const t = translator("en");
  const go = steps(page, "en");
  await go.open();
  await page.getByLabel(t("upload.browse")).setInputFiles(invoice);
  await expect(
    page.getByRole("listitem").filter({ hasText: "ar_invoice.jpg" }),
  ).toContainText(t("upload.ready", { type: t("fileTypes.jpg") }));
  await page.getByRole("button", { name: t("newRunWizard.next") }).click();
  await page.getByText(t("templates.read_scan.title"), { exact: true }).click();
  await page
    .getByRole("combobox", { name: t("templates.read_scan.inputs.0") })
    .click();
  await page.getByRole("option", { name: "ar_invoice.jpg" }).click();
  await go.draft();
  await go.review();
  const url = new URL(page.url()).pathname.replace("/en", "");
  await page.getByRole("button", { name: t("runReview.approve") }).click();
  await page
    .getByRole("dialog", { name: t("runReview.confirmTitle") })
    .getByRole("button", { name: t("runReview.approve") })
    .click();
  await expect(page.getByText(t("runReview.approved"))).toBeVisible();
  await expect(async () => {
    await page.goto(`/en${url}`);
    await expect(
      page.getByRole("heading", { name: t("scanReview.heading") }),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await context.close();
  return url;
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  review = await stoppedRun(browser);
});

const screen: Screen = { id: "scan-review", auth: "in", path: () => review };
const combos: Combo[] = [
  { viewport: "phone", locale: "ar", theme: "light" },
  { viewport: "phone", locale: "en", theme: "dark" },
  { viewport: "laptop", locale: "en", theme: "light" },
  { viewport: "laptop", locale: "ar", theme: "dark" },
];

const pageImage = (page: Page, locale: Combo["locale"]) =>
  page.getByRole("img", {
    name: translator(locale)("scanReview.imageAlt", { page: "1" }),
  });

for (const combo of combos) {
  const { viewport, locale, theme } = combo;
  test(`the page beside its text (${viewport} ${locale} ${theme})`, async ({
    browser,
  }, info) => {
    const t = translator(locale);
    const page = await visit(browser, screen, combo, noSeed);
    const image = pageImage(page, locale);
    await expect(image).toBeVisible();
    // The real page came through the CSP: 1654×2339, sent at most 2,000 px high.
    expect(
      await image.evaluate((img: HTMLImageElement) => img.naturalHeight),
    ).toBe(2000);
    const list = page.getByRole("list", { name: t("scanReview.textHeading") });
    await expect(list.getByText(/الجيزة/)).toBeVisible();
    const weak = list
      .getByRole("listitem")
      .filter({ hasText: t("scanReview.lowConfidence") });
    await expect(weak.filter({ hasText: "01298092220" })).toHaveCount(1);
    expect(await weak.count()).toBeLessThan(
      await list.getByRole("listitem").count(),
    );

    const [picture, text] = [
      (await image.boundingBox())!,
      (await list.boundingBox())!,
    ];
    if (viewport === "phone") {
      expect(text.y).toBeGreaterThan(picture.y + picture.height);
    } else {
      // The page stays in view while the last lines are checked, and a mark sits by its line.
      await list.getByRole("listitem").last().scrollIntoViewIfNeeded();
      await expect(image).toBeInViewport({ ratio: 0.5 });
      const mark = weak.first().getByText(t("scanReview.lowConfidence"));
      const line = (await weak.first().boundingBox())!;
      const box = (await mark.boundingBox())!;
      expect(box.x + box.width).toBeGreaterThan(line.x + line.width * 0.7);
      expect(Math.abs(text.y - picture.y)).toBeLessThan(60);
      expect(picture.x < text.x).toBe(locale === "en");
    }
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBe(0);
    expect(await violations(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath(`${viewport}-${locale}-${theme}.png`),
      fullPage: true,
    });
  });
}

test("the page can be enlarged and closed from the keyboard", async ({
  browser,
}) => {
  const t = translator("en");
  const page = await visit(
    browser,
    screen,
    { viewport: "laptop", locale: "en", theme: "light" },
    noSeed,
  );
  const small = (await pageImage(page, "en").boundingBox())!;
  const enlarge = page.getByRole("button", { name: t("scanReview.enlarge") });
  await enlarge.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img")).toBeVisible();
  const shown = (await dialog.getByRole("img").boundingBox())!;
  expect(shown.width).toBeGreaterThan(small.width);

  await page.keyboard.press("Tab");
  expect(await missingFocusIndicator(page)).toBeNull();
  await page.keyboard.press("PageDown");
  await expect
    .poll(() => dialog.getByRole("group").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  expect(await violations(page)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(enlarge).toBeFocused();
});

test("accepting the warnings from the keyboard brings the run back for approval", async ({
  browser,
}) => {
  const t = translator("en");
  const page = await visit(
    browser,
    screen,
    { viewport: "laptop", locale: "en", theme: "light" },
    noSeed,
  );
  for (const option of await page
    .getByRole("radio", { name: t("runReview.optionContinue") })
    .all()) {
    await option.focus();
    await page.keyboard.press("Space");
    await expect(option).toBeChecked();
  }
  await page
    .getByRole("button", { name: t("runReview.submitAnswers") })
    .focus();
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => !url.pathname.endsWith("/review"));
  await page.goto(`/en${review}`);
  await expect(
    page.getByRole("button", { name: t("runReview.approve") }),
  ).toBeVisible();
});
