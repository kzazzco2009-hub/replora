import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "../support/auth";
import { deleteFile } from "../support/delete-file";
import { sharedSeed, steps, type Seed } from "../support/flow";
import { emailLink } from "../support/mail";
import { closeVisited, visit, type Combo } from "../support/matrix";
import { translator, type Locale } from "../support/messages";
import { clearRateLimits } from "../support/rate-limits";

/** The states `screens.ts` does not reach: dialogs, sheets, failures, empty lists, loading, the invitation. */
const out = path.resolve(import.meta.dirname, "../../e2e-shots/states");
const combos: Combo[] = [
  { viewport: "phone", theme: "light", locale: "ar" },
  { viewport: "phone", theme: "dark", locale: "en" },
  { viewport: "laptop", theme: "dark", locale: "ar" },
  { viewport: "laptop", theme: "light", locale: "en" },
];

type Open = (page: Page, locale: Locale, seed: Seed) => Promise<void>;

const dialogFrom =
  (route: (seed: Seed) => string, button: string): Open =>
  async (page, locale, seed) => {
    await page.goto(`/${locale}${route(seed)}`);
    await page
      .getByRole("button", { name: translator(locale)(button) })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
  };

const states: Record<string, Open> = {
  "dialog-approve": dialogFrom(
    (s) => `/runs/${s.review}/review`,
    "runReview.approve",
  ),
  "dialog-save-workflow": dialogFrom(
    (s) => `/runs/${s.finished}/results`,
    "saveWorkflow.action",
  ),
  "dialog-delete-workflow": dialogFrom(
    (s) => `/workflows/${s.workflow}`,
    "workflowDetail.delete",
  ),
  "dialog-delete-account": dialogFrom(
    () => "/settings/delete-account",
    "account.open",
  ),
  "dialog-delete-file": async (page, locale) => {
    const t = translator(locale);
    await page.goto(`/${locale}/files`);
    await page
      .getByRole("button", {
        name: t("fileList.deleteNamed", { name: "orders.csv" }),
      })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
  },
  "sheet-row-lineage": async (page, locale, seed) => {
    const t = translator(locale);
    await page.goto(`/${locale}/runs/${seed.finished}/results`);
    await page
      .getByRole("button", { name: t("results.lineage.openRow", { row: "1" }) })
      .click();
    await expect(
      page.getByRole("dialog").locator("dl, table, li").first(),
    ).toBeVisible();
  },
  "sheet-step": async (page, locale, seed) => {
    await page.goto(`/${locale}/runs/${seed.review}/review`);
    await page.locator('main button[aria-haspopup="dialog"]').first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
  },
  "run-failed": async (page, locale) => {
    const t = translator(locale);
    const go = steps(page, locale);
    await go.open();
    await go.upload();
    await go.describe();
    await go.draft();
    await go.review();
    await deleteFile(page, "orders.csv");
    await page.getByRole("button", { name: t("runReview.approve") }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: t("runReview.approve") })
      .click();
    await page.getByRole("link", { name: t("runReview.openRun") }).click();
    await expect(
      page.getByRole("heading", { name: t("runProgress.failure.title") }),
    ).toBeVisible({ timeout: 30_000 });
  },
  "runs-loading": async (page, locale) => {
    await page.context().route(/\/workspaces\/[^/]+\/runs/, () => {});
    await page.goto(`/${locale}/runs`);
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
  },
  "runs-offline": async (page, locale) => {
    await page
      .context()
      .route(/\/workspaces\/[^/]+\/runs/, (route) => route.abort());
    await page.goto(`/${locale}/runs`);
    await expect(page.getByRole("main").getByRole("alert").first()).toBeVisible(
      { timeout: 30_000 },
    );
  },
  "page-crashed": async (page, locale) => {
    // A reply the screen cannot draw stands in for any render error.
    await page
      .context()
      .route(/\/workspaces\/[^/]+\/runs/, (route) =>
        route.fulfill({ json: {} }),
      );
    await page.goto(`/${locale}/runs`);
    await expect(
      page.getByRole("heading", {
        name: translator(locale)("errorView.heading"),
      }),
    ).toBeVisible({ timeout: 30_000 });
  },
};

const file = (state: string, { viewport, theme, locale }: Combo) =>
  path.join(out, `${state}__${viewport}__${theme}__${locale}.png`);
const home = { id: "home", auth: "in", path: () => "" } as const;

let data: Seed;
test.afterEach(closeVisited);
test.beforeEach(clearRateLimits);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  mkdirSync(out, { recursive: true });
  data = await sharedSeed(browser);
});

for (const [state, open] of Object.entries(states)) {
  test(state, async ({ browser }) => {
    for (const combo of combos) {
      const page = await visit(browser, home, combo, data);
      await open(page, combo.locale, data);
      await page.screenshot({ path: file(state, combo) });
      await page.context().close();
    }
  });
}

for (const combo of combos) {
  test(`empty lists and the invitation (${combo.viewport} ${combo.locale})`, async ({
    browser,
  }) => {
    const { locale } = combo;
    const t = translator(locale);
    const owner = await visit(
      browser,
      { ...home, auth: "out", path: () => "/sign-in" },
      combo,
      data,
    );
    const [ownerEmail, guestEmail] = [newEmail(), newEmail()];
    await signUpAndVerify(owner, locale, ownerEmail, "New User");
    await signIn(owner, locale, ownerEmail, password);
    await expect(owner).toHaveURL(new RegExp(`/${locale}$`));
    for (const list of ["files", "runs", "workflows"]) {
      await owner.goto(`/${locale}/${list}`);
      await expect(
        owner.getByRole("main").getByRole("link").first(),
      ).toBeVisible();
      await owner.screenshot({ path: file(`empty-${list}`, combo) });
    }
    await owner.goto(`/${locale}/settings/members`);
    await owner.getByLabel(t("invitations.inviteEmailLabel")).fill(guestEmail);
    await owner
      .getByRole("button", { name: t("invitations.inviteSubmit") })
      .click();
    const link = await emailLink(guestEmail, "invite");
    const guest = await visit(
      browser,
      { ...home, auth: "out", path: () => "/sign-in" },
      combo,
      data,
    );
    await signUpAndVerify(guest, locale, guestEmail, "Guest User");
    await signIn(guest, locale, guestEmail, password);
    await expect(guest).toHaveURL(new RegExp(`/${locale}$`));
    await guest.goto(link);
    await expect(
      guest.getByRole("button", { name: t("invitations.acceptSubmit") }),
    ).toBeVisible();
    await guest.screenshot({ path: file("invitation", combo) });
  });
}
