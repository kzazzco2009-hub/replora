import { expect, test, type Browser } from "@playwright/test";
import { browserData } from "./support/browser-data";
import { sharedSeed, type Seed } from "./support/flow";
import { translator } from "./support/messages";
import { authStatePath } from "./support/run-dir";

/**
 * NFR-5: a page's main text is in the HTML the server sends, so a phone does not wait for the
 * scripts and then the API to see it. Seen with scripts off: content streamed behind a skeleton
 * is in the HTML too, but hidden until a script reveals it.
 */
async function expectWithoutScripts(
  browser: Browser,
  url: string,
  text: string,
) {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    storageState: authStatePath(),
  });
  const page = await context.newPage();
  await page.goto(url);
  await expect(
    page.getByText(text).filter({ visible: true }).first(),
  ).toBeVisible();
  await context.close();
}

let seed: Seed;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  seed = await sharedSeed(browser);
});

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);
  const pages: [string, () => string, string][] = [
    ["home", () => "", "orders.csv · payments.csv"],
    ["upload", () => "/new-run", "50.0 MB"],
    ["review", () => `/runs/${seed.review}/review`, t("runReview.planHash")],
    [
      "progress",
      () => `/runs/${seed.finished}`,
      t("runProgress.outcome.succeeded"),
    ],
    ["results", () => `/runs/${seed.finished}/results`, t("results.summary")],
    ["settings", () => "/settings", t("settings.digitsHelp")],
  ];
  for (const [name, path, text] of pages) {
    test(`${name} arrives with its content (${locale})`, async ({
      browser,
    }) => {
      await expectWithoutScripts(browser, `/${locale}${path()}`, text);
    });
  }

  test(`the server's pages match the browser's (${locale})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/hydrat|did not match/i.test(message.text()))
        errors.push(message.text());
    });
    for (const [, path] of pages) {
      await page.goto(`/${locale}${path()}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
    }
    expect(errors).toEqual([]);
  });

  test(`describe arrives with the tasks (${locale})`, async ({
    browser,
    page,
  }) => {
    const me = await (await page.request.get("/api/v1/auth/me")).json();
    const files = await (
      await page.request.get(`/api/v1/workspaces/${me.memberships[0].id}/files`)
    ).json();
    const ids = files.items
      .filter((f: { display_name: string }) =>
        /^(orders|payments)\.csv$/.test(f.display_name),
      )
      .slice(0, 2)
      .map((f: { id: string }) => f.id);
    await expectWithoutScripts(
      browser,
      `/${locale}/new-run?sampleFileIds=${ids}`,
      t("templates.reconcile.description"),
    );
  });
}

test("without a live access cookie the page still loads, from the browser", async ({
  page,
}) => {
  await browserData(page);
  await page.goto("/en");
  await expect(
    page.getByRole("link", { name: "orders.csv · payments.csv" }).first(),
  ).toBeVisible();
});
