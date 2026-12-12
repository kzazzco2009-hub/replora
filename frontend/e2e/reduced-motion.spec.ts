import { expect, test } from "@playwright/test";
import { sharedSeed, type Seed } from "./support/flow";
import { closeVisited, visit } from "./support/matrix";
import { screens } from "./support/screens";

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

for (const screen of screens) {
  test(`reduced motion: ${screen.id} has no animation or transition over 0.01s`, async ({
    browser,
  }) => {
    const page = await visit(
      browser,
      screen,
      { viewport: "laptop", theme: "light", locale: "en" },
      data,
    );
    // Focus and hover start transitions too, so wake the first control up before measuring.
    await page.keyboard.press("Tab");
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running")
        .filter((a) => Number(a.effect?.getComputedTiming().duration) > 10)
        .map((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return `${a.constructor.name} on ${target?.tagName.toLowerCase()}`;
        }),
    );
    expect(running).toEqual([]);
  });
}
