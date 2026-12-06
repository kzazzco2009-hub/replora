import { expect, test } from "@playwright/test";
import { violations, type Violation } from "./support/a11y";
import { sharedSeed, type Seed } from "./support/flow";
import { closeVisited, visit, type Combo } from "./support/matrix";
import { screens } from "./support/screens";

/**
 * Serious or critical axe violations that exist today. A case listed here must still show exactly
 * these rules (so a fix turns it red until the entry is removed); any other violation fails it.
 * F-nn ids are labels from the P11 findings round.
 */
interface KnownIssue extends Partial<Combo> {
  screen: string;
  rules: string[];
  note: string;
}
const KNOWN_ISSUES: KnownIssue[] = [
  {
    screen: "not-found",
    rules: ["html-has-lang"],
    note: "F-01: /en|ar/no-such-page, all viewports and themes: the built-in 404 renders <html> without lang or dir.",
  },
  ...["home", "runs"].map((screen) => ({
    screen,
    theme: "light" as const,
    locale: "en" as const,
    rules: ["color-contrast"],
    note: "F-02: /en home and runs, light, 390 and 1440: the 12px saffron 'Awaiting approval' badge text is about 2.4:1 on white (needs 4.5:1).",
  })),
];

const combos: Combo[] = (["phone", "laptop"] as const).flatMap((viewport) =>
  (["light", "dark"] as const).flatMap((theme) =>
    (["en", "ar"] as const).map((locale) => ({ viewport, theme, locale })),
  ),
);
const known = (screen: string, c: Combo) =>
  KNOWN_ISSUES.filter(
    (k) =>
      k.screen === screen &&
      Object.entries(k).every(
        ([key, value]) => !(key in c) || c[key as keyof Combo] === value,
      ),
  );
const report = (found: Violation[]) =>
  found
    .map((v) => `${v.rule} (${v.impact}): ${v.nodes.join(" | ")}`)
    .join("\n");

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

for (const screen of screens) {
  for (const combo of combos) {
    test(`axe: ${screen.id} ${combo.viewport} ${combo.theme} ${combo.locale}`, async ({
      browser,
    }) => {
      test.setTimeout(120_000);
      const page = await visit(browser, screen, combo, data);
      const found = await violations(page);
      const expected = known(screen.id, combo).flatMap((k) => k.rules);
      const unexpected = found.filter((v) => !expected.includes(v.rule));
      const missing = expected.filter((r) => !found.some((v) => v.rule === r));
      expect(unexpected, report(unexpected)).toEqual([]);
      expect(
        missing,
        `known issue no longer found, remove it: ${missing}`,
      ).toEqual([]);
    });
  }
}
