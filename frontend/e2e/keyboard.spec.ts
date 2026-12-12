import path from "node:path";
import {
  expect,
  test,
  type FileChooser,
  type Locator,
  type Page,
} from "@playwright/test";
import { missingFocusIndicator } from "./support/a11y";
import { sharedSeed, type Seed } from "./support/flow";
import { closeVisited, visit } from "./support/matrix";
import { translator, type Locale } from "./support/messages";
import { screens } from "./support/screens";

const fixtures = ["orders.csv", "payments.csv"];
const fixture = (name: string) =>
  path.join(import.meta.dirname, "fixtures", name);

/**
 * Keyboard problems that exist today. A listed check must still fail in exactly this way (a fix
 * turns it red until the entry is removed). F-nn ids are labels from the P11 findings round.
 */
interface KnownIssue {
  check: "first-tab" | "dialog-focus-return" | "flow-focus";
  screen?: string;
  /** For "flow-focus": the Tab stop without a ring, or "nothing has focus" when a step change drops focus. */
  stop?: string;
  note: string;
}
const KNOWN_ISSUES: KnownIssue[] = [];
const known = (check: KnownIssue["check"], screen?: string) =>
  KNOWN_ISSUES.some((k) => k.check === check && k.screen === screen);

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

const isFocused = async (target: Locator) =>
  (await target.count()) === 1 &&
  (await target.evaluate((el) => el === document.activeElement));

/** Presses `key` until `target` has focus, noting any stop on the way that shows no focus ring. */
async function pressUntil(
  page: Page,
  key: string,
  target: Locator,
  lacking: Set<string>,
) {
  for (let step = 0; step < 80; step++) {
    if (await isFocused(target)) return;
    await page.keyboard.press(key);
    if (key === "Tab") {
      const missing = await missingFocusIndicator(page);
      if (missing) lacking.add(missing);
    }
  }
  throw new Error(`${key} never reached the target`);
}

// Wizard steps are reached by clicking, so focus does not start at the top; the golden flow below covers them.
for (const screen of screens.filter((s) => !s.prepare)) {
  test(`first Tab on ${screen.id} reaches the skip link or the nav`, async ({
    browser,
  }) => {
    const page = await visit(
      browser,
      screen,
      { viewport: "laptop", theme: "light", locale: "en" },
      data,
    );
    await page.keyboard.press("Tab");
    const lacksFocusTarget = known("first-tab", screen.id);
    if (!lacksFocusTarget) expect(await missingFocusIndicator(page)).toBeNull();
    const first = await page.evaluate(() => ({
      skip: document.activeElement?.matches('a[href="#main-content"]') ?? false,
      nav: Boolean(document.activeElement?.closest("nav")),
      action: Boolean(document.activeElement?.matches("main a, main button")),
    }));
    // The 404 has no nav: its only action ("Back to home") inside <main> also counts.
    const reached =
      first.skip || first.nav || (screen.id === "not-found" && first.action);
    expect(reached, "first Tab target").toBe(!lacksFocusTarget);
  });
}

for (const locale of ["en", "ar"] as Locale[]) {
  test(`the golden flow works with the keyboard alone (${locale})`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const t = translator(locale);
    const page = await visit(
      browser,
      screens.find((s) => s.id === "new-run-upload")!,
      { viewport: "laptop", theme: "light", locale },
      data,
    );
    const lacking = new Set<string>();
    const tab = (target: Locator) => pressUntil(page, "Tab", target, lacking);

    // The file input is also exposed as a "button"; only the real <button> takes focus.
    const browse = page
      .getByRole("button", { name: t("upload.browse") })
      .and(page.locator("button"));
    // Keys pressed before React hydrates are lost: wait until the button has its handlers.
    await expect
      .poll(() =>
        browse.evaluate((el) =>
          Object.keys(el).some((key) => key.startsWith("__reactProps")),
        ),
      )
      .toBe(true);
    // F-09: a hydration mismatch can rebuild the tree and drop focus (see findings); retry until Enter sticks.
    let chooser!: FileChooser;
    await expect(async () => {
      await tab(browse);
      const opened = page.waitForEvent("filechooser", { timeout: 3_000 });
      await page.keyboard.press("Enter");
      chooser = await opened;
    }).toPass({ timeout: 30_000 });
    await chooser.setFiles(fixtures.map(fixture));
    await expect(
      page.getByRole("listitem").filter({ hasText: fixtures[1] }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
    await tab(page.getByRole("button", { name: t("newRunWizard.next") }));
    await page.keyboard.press("Enter");
    // The step change must leave focus on the new step's title (P11 F-08), not on <body>.
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: t("newRunWizard.stepDescribe"),
      }),
    ).toBeFocused();

    const template = t("templates.reconcile.title");
    // The templates load after the step opens; Tab pressed before they appear walks off the page.
    await expect(page.getByRole("radio", { name: template })).toBeVisible();
    await tab(page.getByRole("radio", { name: template }));
    await page.keyboard.press("Space");
    await expect(page.getByRole("radio", { name: template })).toBeChecked();
    for (const [index, name] of fixtures.entries()) {
      await tab(
        page.getByRole("combobox", {
          name: t(`templates.reconcile.inputs.${index}`),
        }),
      );
      await page.keyboard.press("Enter");
      await pressUntil(
        page,
        "ArrowDown",
        page.getByRole("option", { name }),
        lacking,
      );
      await page.keyboard.press("Enter");
    }
    await tab(page.getByRole("button", { name: t("describe.createDraft") }));
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: t("describe.draftCreatedHeading") }),
    ).toBeFocused();
    await tab(page.getByRole("button", { name: t("describe.review") }));
    await page.keyboard.press("Enter");
    // A client navigation leaves focus on the new page's <main>.
    await expect(page.getByRole("main")).toBeFocused({ timeout: 30_000 });

    const approve = page.getByRole("button", { name: t("runReview.approve") });
    // The plan loads after the page opens; wait for it, as a user would.
    await expect(approve).toBeVisible({ timeout: 30_000 });
    // The rail is one Tab stop; the arrows follow the reading direction (T11.2).
    const stations = page
      .getByRole("list", { name: t("runReview.pipeline") })
      .getByRole("button");
    await tab(stations.first());
    await page.keyboard.press(locale === "ar" ? "ArrowLeft" : "ArrowRight");
    await expect(stations.nth(1)).toBeFocused();
    expect(await missingFocusIndicator(page)).toBeNull();
    await page.keyboard.press("Enter");
    const detail = page.getByRole("dialog");
    await expect(detail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
    await expect(stations.nth(1)).toBeFocused();
    await tab(approve);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: t("runReview.confirmTitle"),
    });
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    if (known("dialog-focus-return"))
      await expect(page.locator("body")).toBeFocused();
    else await expect(approve).toBeFocused();
    await tab(approve);
    await page.keyboard.press("Enter");
    await pressUntil(
      page,
      "Tab",
      dialog.getByRole("button", { name: t("runReview.approve") }),
      lacking,
    );
    await page.keyboard.press("Space");

    // Wait for the approval to land before tabbing on: Tab pressed earlier walks off the page.
    const openRun = page.getByRole("link", { name: t("runReview.openRun") });
    await expect(openRun).toBeVisible({ timeout: 30_000 });
    await tab(openRun);
    await page.keyboard.press("Enter");
    await expect(
      page.getByText(t("runProgress.outcome.succeeded")),
    ).toBeVisible({
      timeout: 60_000,
    });
    const viewResults = page.getByRole("link", {
      name: t("runProgress.viewResults"),
    });
    await expect(viewResults).toBeVisible();
    await tab(viewResults);
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: t("results.heading") }),
    ).toBeVisible({ timeout: 30_000 });

    const expected = KNOWN_ISSUES.filter((k) => k.check === "flow-focus").map(
      (k) => k.stop,
    );
    expect([...lacking].sort()).toEqual(expected.sort());
  });
}
