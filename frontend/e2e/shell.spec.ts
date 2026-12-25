import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type Page,
  type Route,
} from "@playwright/test";
import { browserData } from "./support/browser-data";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { steps } from "./support/flow";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { runDir } from "./support/run-dir";

/** T9.7 (responsive shell, no horizontal scroll at 320 px) and T9.8 (skeletons, CLS < 0.05). */
const state = () => path.join(runDir(), "shell-user.json");
const newState = () => path.join(runDir(), "shell-new-user.json");
const locales = ["en", "ar"] as const;

/** A signed-in new user in their own context. */
async function newUser(browser: Browser) {
  clearRateLimits();
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const email = newEmail();
  await signUpAndVerify(page, "en", email, "Shell User");
  await signIn(page, "en", email, password);
  await expect(page).toHaveURL(/\/en$/);
  return { context, page };
}

/**
 * Own users, whatever ran before: one with nothing, and one with a finished run, two files and
 * a workflow.
 */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const empty = await newUser(browser);
  await empty.context.storageState({ path: newState() });
  await empty.context.close();

  const { context, page } = await newUser(browser);
  const t = translator("en");
  const go = steps(page, "en");
  await go.open();
  await go.upload();
  await go.describe();
  await go.draft();
  await page.getByRole("button", { name: t("saveWorkflow.action") }).click();
  await page.getByLabel(t("saveWorkflow.name")).fill("Monthly reconciliation");
  await page
    .getByRole("button", { name: t("saveWorkflow.save"), exact: true })
    .click();
  await expect(page.getByText(t("saveWorkflow.saved"))).toBeVisible();
  await page.keyboard.press("Escape");
  await go.review();
  await go.approve();
  await context.storageState({ path: state() });
  await context.close();
});

test.use({ storageState: state() });

type Name = "home" | "files" | "runs" | "workflows" | "settings" | "new-run";

/** The path after `/<locale>` and what is on screen only once the data has arrived. */
function target(page: Page, locale: Locale, name: Name) {
  const t = translator(locale);
  const row = page.getByRole("row").nth(1);
  return {
    home: {
      path: "",
      ready: [
        page
          .getByRole("region", { name: t("home.recentRuns") })
          .getByRole("listitem"),
        page.getByRole("link", { name: "Monthly reconciliation" }),
      ],
    },
    files: {
      path: "/files",
      // A card below `md`, a row header from there up.
      ready: [
        page.getByText("orders.csv", { exact: true }).filter({ visible: true }),
      ],
    },
    runs: { path: "/runs", ready: [row.getByRole("link")] },
    workflows: {
      path: "/workflows",
      ready: [page.getByRole("link", { name: "Monthly reconciliation" })],
    },
    settings: {
      path: "/settings",
      ready: [page.getByRole("button", { name: t("settings.save") })],
    },
    "new-run": {
      path: "/new-run",
      ready: [page.getByRole("button", { name: t("upload.browse") }).first()],
    },
  }[name];
}

const sizes = {
  sidebar: { width: 1440, height: 900 },
  rail: { width: 820, height: 1180 },
  bottom: { width: 390, height: 844 },
};

for (const locale of locales) {
  for (const [kind, viewport] of Object.entries(sizes)) {
    test.describe(`${kind} ${locale}`, () => {
      test.use({ viewport });

      test(`${viewport.width} px shows the ${kind} navigation`, async ({
        page,
      }) => {
        const t = translator(locale);
        await page.goto(`/${locale}`);
        // Hidden navigations leave the accessibility tree, so exactly one remains.
        const nav = page.getByRole("navigation", {
          name: t("shell.primaryNav"),
        });
        await expect(nav).toHaveCount(1);
        const box = (await nav.boundingBox())!;
        const start =
          locale === "ar" ? viewport.width - (box.x + box.width) : box.x;
        expect(start).toBe(0);
        if (kind === "bottom") {
          expect(box.width).toBe(viewport.width);
          expect(box.y + box.height).toBe(viewport.height);
        } else {
          expect(box.width).toBe(kind === "sidebar" ? 248 : 64);
        }
      });
    });
  }

  test.describe(`320 px ${locale}`, () => {
    test.use({ viewport: { width: 320, height: 640 } });

    for (const name of [
      "home",
      "files",
      "runs",
      "workflows",
      "settings",
      "new-run",
    ] as const) {
      test(`${name} has no horizontal scroll`, async ({ page }) => {
        const screen = target(page, locale, name);
        await page.goto(`/${locale}${screen.path}`);
        for (const ready of screen.ready)
          await expect(ready.first()).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        const { scroll, client } = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        }));
        expect(scroll).toBeLessThanOrEqual(client);
      });
    }

    test("a long file name wraps inside its card", async ({ page }) => {
      const long = `orders_${"reconciled".repeat(8)}.csv`;
      await page.route(/\/files(\?|$)/, async (route) => {
        if (route.request().resourceType() === "document")
          return route.fallback();
        const response = await route.fetch();
        const body = (await response.json()) as {
          items: { display_name: string }[];
        };
        body.items[0].display_name = long;
        await route.fulfill({ response, json: body });
      });
      await page.goto(`/${locale}/files`);
      await expect(page.getByRole("listitem", { name: long })).toBeVisible();
      const scroll = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(scroll).toBeLessThanOrEqual(320);
    });
  });
}

interface ShiftWindow extends Window {
  layoutShift: () => number;
}

/** Sums every `layout-shift` without recent input: an upper bound of CLS (its worst window). */
async function watchLayout(page: Page) {
  await page.addInitScript(() => {
    type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
    let total = 0;
    const add = (entries: PerformanceEntryList) => {
      for (const entry of entries as Shift[])
        if (!entry.hadRecentInput) total += entry.value;
    };
    const observer = new PerformanceObserver((list) => add(list.getEntries()));
    observer.observe({ type: "layout-shift", buffered: true });
    (window as unknown as ShiftWindow).layoutShift = () => {
      add(observer.takeRecords());
      return total;
    };
  });
}

/** The total after two more frames, so shifts from the last render are recorded. */
const layoutShift = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            done((window as unknown as ShiftWindow).layoutShift()),
          ),
        ),
      ),
  );

/** Holds the list endpoints until the returned function is called, in place of a timed delay. */
async function holdLists(page: Page) {
  const held: Route[] = [];
  let open = false;
  await browserData(page);
  await page.route(
    /\/api\/v1\/workspaces\/[^/]+\/(files|runs|workflows)(\?|$)/,
    async (route) => {
      if (open) await route.continue();
      else held.push(route);
    },
  );
  return async () => {
    open = true;
    await Promise.all(held.splice(0).map((route) => route.continue()));
  };
}

const loading = {
  home: ["runHistory.loading", "workflowList.loading"],
  files: ["fileList.loading"],
  runs: ["runHistory.loading"],
  workflows: ["workflowList.loading"],
};

for (const locale of locales) {
  for (const [size, viewport] of Object.entries({
    phone: sizes.bottom,
    laptop: { width: 1280, height: 800 },
  })) {
    test.describe(`loading ${size} ${locale}`, () => {
      test.use({ viewport });

      for (const [name, labels] of Object.entries(loading)) {
        test(`${name}: skeleton, then data without a layout shift`, async ({
          page,
        }) => {
          const t = translator(locale);
          const screen = target(page, locale, name as Name);
          await watchLayout(page);
          const release = await holdLists(page);
          await page.goto(`/${locale}${screen.path}`);
          for (const label of labels)
            await expect(
              page.getByRole("status", { name: t(label) }),
            ).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          await release();
          for (const ready of screen.ready)
            await expect(ready.first()).toBeVisible();
          for (const label of labels)
            await expect(
              page.getByRole("status", { name: t(label) }),
            ).toHaveCount(0);
          expect(await layoutShift(page)).toBeLessThan(0.05);
        });
      }
    });
  }
}

/** A first visit: no runs yet, so the onboarding card is decided only when the data arrives. */
for (const locale of locales) {
  for (const [size, viewport] of Object.entries({
    phone: sizes.bottom,
    laptop: { width: 1280, height: 800 },
  })) {
    test.describe(`first visit ${size} ${locale}`, () => {
      test.use({
        viewport,
        storageState: newState(),
      });

      test("home: the onboarding card arrives without a layout shift", async ({
        page,
      }) => {
        const t = translator(locale);
        await watchLayout(page);
        const release = await holdLists(page);
        await page.goto(`/${locale}`);
        for (const label of loading.home)
          await expect(
            page.getByRole("status", { name: t(label) }),
          ).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await release();
        await expect(
          page.getByRole("button", { name: t("onboarding.tryIt") }),
        ).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        expect(await layoutShift(page)).toBeLessThan(0.05);
      });
    });
  }
}

test("the layout-shift measurement does see a shift", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium reports layout shifts");
  await watchLayout(page);
  await page.goto("/en/files");
  await expect(
    page.getByRole("rowheader", { name: "orders.csv" }),
  ).toBeVisible();
  const before = await layoutShift(page);
  await page.evaluate(() => {
    const block = document.createElement("div");
    block.style.height = "300px";
    document.getElementById("main-content")!.prepend(block);
  });
  expect((await layoutShift(page)) - before).toBeGreaterThan(0.05);
});
