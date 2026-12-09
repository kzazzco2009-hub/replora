import { expect, test } from "@playwright/test";
import { sharedSeed, type Seed } from "../support/flow";
import { closeVisited, viewports, visit, type Combo } from "../support/matrix";
import { screens } from "../support/screens";
import { stable } from "./stable";

/** The MVP flow, in all 12 combinations. Every other screen is light theme, phone and laptop. */
const keyScreens = [
  "sign-in",
  "home",
  "new-run-describe",
  "run-review",
  "run-progress",
  "run-results",
];

const combos: Combo[] = (
  Object.keys(viewports) as (keyof typeof viewports)[]
).flatMap((viewport) =>
  (["light", "dark"] as const).flatMap((theme) =>
    (["en", "ar"] as const).map((locale) => ({ viewport, theme, locale })),
  ),
);
const combosFor = (screen: string) =>
  keyScreens.includes(screen)
    ? combos
    : combos.filter((c) => c.theme === "light" && c.viewport !== "tablet");

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

// The wizard screens upload more files, so they go last: every list then shows only the seed.
const ordered = [
  ...screens.filter((s) => !s.prepare),
  ...screens.filter((s) => s.prepare),
];

for (const screen of ordered) {
  for (const combo of combosFor(screen.id)) {
    const name = `${screen.id}-${viewports[combo.viewport].width}-${combo.theme}-${combo.locale}`;
    test(name, async ({ browser }) => {
      test.setTimeout(120_000);
      const page = await visit(browser, screen, combo, data, stable);
      await expect(page).toHaveScreenshot(`${name}.png`, {
        fullPage: true,
        // Ids and plan hashes are new on every run; all are set in the mono font.
        mask: [page.locator(".font-mono")],
      });
      await page.context().unrouteAll({ behavior: "ignoreErrors" });
    });
  }
}
