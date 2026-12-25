import { expect, test } from "@playwright/test";
import { sharedSeed } from "./support/flow";
import { translator } from "./support/messages";

/** P11 C-03 (design.md §6): on a phone "Approve and run" stays above the tab bar. */
test.use({ viewport: { width: 390, height: 600 } });

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: the approve button is in view above the tab bar`, async ({
    browser,
    page,
  }) => {
    const t = translator(locale);
    const seed = await sharedSeed(browser);
    await page.goto(`/${locale}/runs/${seed.review}/review`);
    const approve = page.getByRole("button", { name: t("runReview.approve") });
    // Enabled once the plan's steps are there; the button itself comes with the first HTML.
    await expect(approve).toBeEnabled();
    // A page that fits the screen would prove nothing.
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeGreaterThan(600);
    const tabs = page.getByRole("navigation", { name: t("shell.primaryNav") });
    const button = (await approve.boundingBox())!;
    const bar = (await tabs.boundingBox())!;
    expect(button.y).toBeGreaterThanOrEqual(0);
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
  });
}
