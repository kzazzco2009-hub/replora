import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { violations } from "./support/a11y";
import { steps } from "./support/flow";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { authStatePath } from "./support/run-dir";

/** T13.4: the replay dialog and the mapping editor on phone, tablet and laptop. */
const viewports = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  laptop: { width: 1280, height: 800 },
};

/** Serious or critical axe violations that exist today, as `<viewport> <locale> <step>`: rule ids. */
const KNOWN_ISSUES: Record<string, string[]> = {};

const t = translator("en");

/** Uploaded files are listed by name, so each viewport, and each retry (a new worker), uploads its own copies. */
const stamp = Date.now().toString(36);
const files = (viewport: string) => {
  const file = (fixture: string) => ({
    name: `${viewport}-${stamp}-${fixture}`,
    mimeType: "text/csv",
    buffer: readFileSync(path.join(import.meta.dirname, "fixtures", fixture)),
  });
  return {
    first: [file("orders.csv"), file("payments.csv")],
    same: [file("replay-orders.csv"), file("replay-payments.csv")],
    drifted: file("drift-payments.csv"),
  };
};

/** Runs the reconcile template on the first pair and saves its draft; returns the workflow id. */
async function saveWorkflow(page: Page, viewport: string): Promise<string> {
  const { first, same, drifted } = files(viewport);
  const all = [...first, ...same, drifted];
  const go = steps(page, "en");
  await go.open();
  await page.getByLabel(t("upload.browse")).setInputFiles(all);
  for (const { name } of all) {
    await expect(
      page.getByRole("listitem").filter({ hasText: name }),
    ).toContainText(t("upload.ready", { type: "CSV" }));
  }
  await page.getByRole("button", { name: t("newRunWizard.next") }).click();
  await page.getByText(t("templates.reconcile.title"), { exact: true }).click();
  for (const [index, { name }] of first.entries()) {
    await page
      .getByRole("combobox", {
        name: t(`templates.reconcile.inputs.${index}`),
      })
      .click();
    await page.getByRole("option", { name, exact: true }).click();
  }
  await go.draft();

  // The UI offers "Save as workflow" on the draft only: a run does not keep its draft id.
  await page.getByRole("button", { name: t("saveWorkflow.action") }).click();
  const dialog = page.getByRole("dialog", { name: t("saveWorkflow.title") });
  await dialog.getByLabel(t("saveWorkflow.name")).fill(`Replay ${viewport}`);
  await dialog.getByRole("button", { name: t("saveWorkflow.save") }).click();
  const href = await dialog
    .getByRole("link", { name: t("saveWorkflow.openWorkflow") })
    .getAttribute("href");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await go.review();
  await go.approve();
  await go.results();
  await expectCounts(page, { matched: 2, value_diff: 1 });
  return href!.split("/").at(-1)!;
}

async function expectCounts(
  page: Page,
  counts: { matched: number; value_diff: number },
) {
  for (const [status, count] of Object.entries(counts)) {
    await expect(
      page
        .locator("dl > div")
        .filter({ hasText: t(`results.statuses.${status}`) })
        .locator("dd"),
    ).toHaveText(String(count));
  }
}

const trigger = (page: Page, locale: Locale) =>
  page.getByRole("button", { name: translator(locale)("runAgain.action") });
const runAgain = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: translator(locale)("runAgain.title") });

async function openDialog(page: Page, locale: Locale): Promise<Locator> {
  await trigger(page, locale).click();
  const dialog = runAgain(page, locale);
  await expect(dialog.getByRole("combobox")).toHaveCount(2);
  return dialog;
}

async function choose(page: Page, dialog: Locator, names: string[]) {
  for (const [index, name] of names.entries()) {
    await dialog.getByRole("combobox").nth(index).click();
    await page.getByRole("option", { name, exact: true }).click();
  }
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeEnabled();
  for (let step = 0; step < 40; step++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the target");
}

/** Opens a select and picks an option with the keys alone, waiting for each focus move. */
async function pickByKeyboard(page: Page, select: Locator, name: string) {
  await tabTo(page, select);
  await page.keyboard.press("Enter");
  const options = page.getByRole("option");
  await expect(page.locator('[role="option"]:focus')).toBeVisible();
  await page.keyboard.press("Home");
  await expect(options.first()).toBeFocused();
  const index = (await options.allTextContents()).indexOf(name);
  expect(index, `option ${name}`).toBeGreaterThanOrEqual(0);
  for (let next = 1; next <= index; next++) {
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(next)).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(select).toHaveText(name);
  await expect(select).toBeFocused();
}

async function expectFocusTrapped(page: Page, dialog: Locator) {
  const stops = await dialog.locator("button:enabled").count();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let step = 0; step <= stops; step++) {
      await page.keyboard.press(key);
      expect(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
        `${key} left the dialog`,
      ).toBe(true);
    }
  }
}

/** No sideways scroll on the page or the dialog, and the action can be scrolled fully into view. */
async function expectReachable(page: Page, dialog: Locator, action: Locator) {
  for (const box of [page.locator("html"), dialog]) {
    expect(
      await box.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(0);
  }
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport({ ratio: 1 });
}

/** The newest run and the workflow's latest version, as the server has them. */
async function serverState(page: Page, workflowId: string) {
  const get = async <T>(url: string) =>
    (await (await page.request.get(`/api/v1${url}`)).json()) as T;
  const me = await get<{ memberships: { id: string }[] }>("/auth/me");
  const base = `/workspaces/${me.memberships[0].id}`;
  const runs = await get<{ items: { id: string }[] }>(`${base}/runs`);
  const workflow = await get<{ latest_version: number }>(
    `${base}/workflows/${workflowId}`,
  );
  return { run: runs.items[0].id, version: workflow.latest_version };
}

for (const [viewport, size] of Object.entries(viewports)) {
  test.describe(viewport, () => {
    // Serial: the tests share one workflow, and the last one gives it a version 2.
    test.describe.configure({ mode: "serial" });
    test.use({ viewport: size });

    const { same, drifted } = files(viewport);
    const compatible = same.map((file) => file.name);
    const renamed = [same[0].name, drifted.name];
    let workflowId: string;

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(180_000);
      clearRateLimits();
      const context = await browser.newContext({
        baseURL: "http://localhost:3000",
        storageState: authStatePath(),
        viewport: size,
      });
      workflowId = await saveWorkflow(await context.newPage(), viewport);
      await context.close();
    });

    test("compatible replay: no mapping step, approved and reported", async ({
      page,
    }) => {
      await page.goto(`/en/workflows/${workflowId}`);
      const dialog = await openDialog(page, "en");
      await choose(page, dialog, compatible);
      await dialog.getByRole("button", { name: t("runAgain.check") }).click();
      await expect(dialog.getByText(t("runAgain.compatible"))).toBeVisible();
      await expect(
        dialog.getByRole("heading", { name: t("mapping.title") }),
      ).toHaveCount(0);
      await expect(dialog.getByRole("combobox")).toHaveCount(2);

      const start = dialog.getByRole("button", { name: t("runAgain.start") });
      await expectReachable(page, dialog, start);
      await start.click();
      const go = steps(page, "en");
      await expect(
        page.getByRole("heading", { name: t("runReview.heading") }),
      ).toBeVisible();
      await go.approve();
      await go.results();
      await expectCounts(page, { matched: 3, value_diff: 2 });
    });

    if (viewport === "laptop") {
      test("a file list longer than the screen scrolls inside it", async ({
        page,
      }) => {
        await page.setViewportSize({ width: size.width, height: 400 });
        await page.goto(`/en/workflows/${workflowId}`);
        const dialog = await openDialog(page, "en");
        await dialog.getByRole("combobox").first().click();
        await expect(page.getByRole("listbox")).toBeInViewport({ ratio: 1 });
        const last = page.getByRole("option").last();
        const name = await last.innerText();
        await last.click();
        await expect(dialog.getByRole("combobox").first()).toHaveText(name);
      });
    }

    test("drift dialog: traps focus, and leaving it creates nothing", async ({
      page,
    }) => {
      const writes: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith("/api/") && request.method() !== "GET")
          writes.push(pathname.split("/").at(-1)!);
      });
      await page.goto(`/en/workflows/${workflowId}`);
      const opener = trigger(page, "en");
      const dialog = runAgain(page, "en");
      const before = await serverState(page, workflowId);

      await tabTo(page, opener);
      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("combobox")).toHaveCount(2);
      await expectFocusTrapped(page, dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();

      for (const leave of ["Escape", "close button"]) {
        await openDialog(page, "en");
        await choose(page, dialog, renamed);
        await dialog.getByRole("button", { name: t("runAgain.check") }).click();
        const save = dialog.getByRole("button", { name: t("mapping.save") });
        await expect(save).toBeEnabled();
        await expectReachable(page, dialog, save);
        await expectFocusTrapped(page, dialog);
        if (leave === "Escape") await page.keyboard.press("Escape");
        else {
          await dialog
            .getByRole("button", { name: t("runAgain.close") })
            .click();
        }
        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
      }

      expect(writes).toEqual(["replay-check", "replay-check"]);
      expect(await serverState(page, workflowId)).toEqual(before);
    });

    if (viewport !== "tablet") {
      for (const locale of ["en", "ar"] as const) {
        test(`axe: replay dialog and mapping editor (${locale})`, async ({
          page,
        }) => {
          const m = translator(locale);
          const check = async (step: "dialog" | "mapping") => {
            const found = await violations(page);
            expect(
              found.map((v) => v.rule),
              JSON.stringify(found),
            ).toEqual(KNOWN_ISSUES[`${viewport} ${locale} ${step}`] ?? []);
          };
          await page.goto(`/${locale}/workflows/${workflowId}`);
          await expect(page.locator("html")).toHaveAttribute(
            "dir",
            locale === "ar" ? "rtl" : "ltr",
          );
          const dialog = await openDialog(page, locale);
          await check("dialog");
          await choose(page, dialog, renamed);
          await dialog
            .getByRole("button", { name: m("runAgain.check") })
            .click();
          const save = dialog.getByRole("button", { name: m("mapping.save") });
          await expect(save).toBeEnabled();
          await expectReachable(page, dialog, save);
          await check("mapping");
        });
      }
    }

    test("drift replay by keyboard: the suggested mapping starts the run", async ({
      page,
    }) => {
      await page.goto(`/en/workflows/${workflowId}`);
      const dialog = runAgain(page, "en");
      await tabTo(page, trigger(page, "en"));
      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("combobox")).toHaveCount(2);
      for (const [index, name] of renamed.entries()) {
        await pickByKeyboard(
          page,
          dialog.getByRole("combobox").nth(index),
          name,
        );
      }
      await tabTo(
        page,
        dialog.getByRole("button", { name: t("runAgain.check") }),
      );
      await page.keyboard.press("Enter");

      const column = dialog.getByRole("combobox", { name: /: amount$/ });
      await expect(column).toHaveText("paid_amount");
      await expect(dialog.getByText(t("mapping.suggested"))).toBeVisible();
      await pickByKeyboard(page, column, "order_id");
      await expect(dialog.getByText(t("mapping.suggested"))).toBeHidden();
      await pickByKeyboard(page, column, "paid_amount");

      const save = dialog.getByRole("button", { name: t("mapping.save") });
      await tabTo(page, save);
      await page.keyboard.press("Space");
      await expect(
        dialog.getByText(t("mapping.savedVersion", { version: "2" })),
      ).toBeVisible();
      const start = dialog.getByRole("button", { name: t("runAgain.start") });
      await tabTo(page, start);
      await expectReachable(page, dialog, start);
      await page.keyboard.press("Enter");

      await expect(
        page.getByRole("heading", { name: t("runReview.heading") }),
      ).toBeVisible();
      const go = steps(page, "en");
      await go.approve();
      await go.results();
      await expectCounts(page, { matched: 3, value_diff: 2 });
    });
  });
}
