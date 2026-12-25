import { expect, test, type Page } from "@playwright/test";
import { sharedSeed, type Seed } from "./support/flow";
import { translator } from "./support/messages";

/** D-05: sticky table cells and the sticky approve bar must stay behind an open dialog or sheet. */
let data: Seed;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

/** What is painted over the open dialog, probed on a grid of points inside it. */
async function covering(page: Page) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog.evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    );
    // An open dialog turns pointer events off for the page, which would hide its elements from the probe.
    const style = document.createElement("style");
    style.textContent = "* { pointer-events: auto !important; }";
    document.head.append(style);
    const box = el.getBoundingClientRect();
    const found = new Set<string>();
    for (let i = 1; i < 20; i++)
      for (let j = 1; j < 20; j++) {
        const hit = document.elementFromPoint(
          box.left + (box.width * i) / 20,
          box.top + (box.height * j) / 20,
        );
        if (hit && !el.contains(hit))
          found.add(`${hit.tagName} ${hit.textContent?.slice(0, 30)}`);
      }
    style.remove();
    return [...found];
  });
}

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`nothing covers the delete dialog on a laptop (${locale})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${locale}/files`);
    await page
      .getByRole("button", {
        name: t("fileList.deleteNamed", { name: "orders.csv" }),
      })
      .first()
      .click();
    expect(await covering(page)).toEqual([]);
  });

  test(`nothing covers the row's source on a phone (${locale})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/runs/${data.finished}/results`);
    await page
      .getByRole("button", { name: t("results.lineage.openRow", { row: "1" }) })
      .click();
    expect(await covering(page)).toEqual([]);
    // D-06: the source is named as the user named it.
    await expect(
      page.getByRole("dialog").getByText("orders.csv"),
    ).toBeVisible();
  });

  test(`nothing covers a step's details on a phone (${locale})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}/runs/${data.review}/review`);
    await page.locator('main button[aria-haspopup="dialog"]').first().click();
    expect(await covering(page)).toEqual([]);
  });
}
