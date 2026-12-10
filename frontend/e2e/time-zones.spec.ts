import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { steps } from "./support/flow";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { runDir } from "./support/run-dir";

/**
 * T10.10. Times follow the timezone saved on the profile, not the browser's; each zone here is
 * set on both. The lists' timestamps are rewritten in the browser to known instants.
 */
const state = () => path.join(runDir(), "zones-user.json");
const winter = "2026-01-15T22:30:00Z";
const shown = {
  UTC: { en: "Jan 15, 2026, 10:30 PM", ar: "15‏/01‏/2026، 10:30 م" },
  "Africa/Cairo": {
    en: "Jan 16, 2026, 12:30 AM",
    ar: "16‏/01‏/2026، 12:30 ص",
  },
  "Asia/Riyadh": { en: "Jan 16, 2026, 1:30 AM", ar: "16‏/01‏/2026، 1:30 ص" },
};

/** An own user with one finished run and two files; the shared user's profile stays untouched. */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  clearRateLimits();
  const context = await browser.newContext({
    baseURL: "http://localhost:3000",
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  const email = newEmail();
  await signUpAndVerify(page, "en", email, "Zone User");
  await signIn(page, "en", email, password);
  await expect(page).toHaveURL(/\/en$/);
  const go = steps(page, "en");
  await go.open();
  await go.upload();
  await go.describe();
  await go.draft();
  await go.review();
  await go.approve();
  await context.storageState({ path: state() });
  await context.close();
});

test.use({ storageState: state() });

type Row = { created_at: string; finished_at?: string | null };

/** The runs list shows `first` as created and `second` as finished; the files list, one each. */
async function pinTimes(page: Page, first: string, second: string) {
  await page.route(/\/workspaces\/[^/]+\/(runs|files)(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { items: Row[] };
    const runs = route.request().url().includes("/runs");
    const items = body.items.map((item, index) =>
      runs
        ? { ...item, created_at: first, finished_at: second }
        : { ...item, created_at: index === 0 ? first : second },
    );
    await route.fulfill({ response, json: { ...body, items } });
  });
}

/** The run page's own read, so its two times are known instants too. */
async function pinRun(page: Page, created: string, finished: string) {
  await page.route(/\/workspaces\/[^/]+\/runs\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Row;
    const json = { ...body, created_at: created, finished_at: finished };
    await route.fulfill({ response, json });
  });
}

async function expectLists(
  page: Page,
  locale: "en" | "ar",
  texts: [string, string],
) {
  for (const list of ["runs", "files"]) {
    await page.goto(`/${locale}/${list}`);
    await expect(page.locator("tbody time")).toHaveText(texts);
  }
}

// Runs first: the profile is still as sign-up left it. A finding, as it is today: register
// takes no timezone, and `/auth/me` does not say whether one was ever chosen.
test.describe("a new account in a Cairo browser", () => {
  test.use({ timezoneId: "Africa/Cairo" });

  for (const locale of ["en", "ar"] as const) {
    test(`sees UTC until a timezone is saved (${locale})`, async ({ page }) => {
      await pinTimes(page, winter, winter);
      const text = shown.UTC[locale];
      await expectLists(page, locale, [text, text]);
    });
  }
});

/** Every change of offset in 2026, as the browser's own timezone data has it. */
function offsetChanges(page: Page, timeZone: string) {
  return page.evaluate((timeZone) => {
    const format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    });
    const minutes = (time: number) => {
      const name = format
        .formatToParts(time)
        .find((part) => part.type === "timeZoneName")!.value;
      const [hours, rest] = name.slice(3).split(":").map(Number);
      return hours * 60 + rest;
    };
    const found: { at: number; before: number; after: number }[] = [];
    const hour = 3_600_000;
    for (let at = Date.UTC(2026, 0, 1); at < Date.UTC(2027, 0, 1); at += hour) {
      const before = minutes(at - hour);
      const after = minutes(at);
      if (before !== after) found.push({ at, before, after });
    }
    return found;
  }, timeZone);
}

/** The wall clock at `offset`, formatted as UTC: the expected text without the zone's rules. */
const wallClock = (page: Page, locale: string, time: number, offset: number) =>
  page.evaluate(
    ([locale, local]) =>
      new Intl.DateTimeFormat(locale as string, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
        numberingSystem: "latn",
      }).format(local as number),
    [locale, time + offset * 60_000] as const,
  );

for (const zone of ["Africa/Cairo", "Asia/Riyadh"] as const) {
  test.describe(zone, () => {
    test.use({ timezoneId: zone });

    test.beforeEach(async ({ page }) => {
      const t = translator("en");
      await page.goto("/en/settings");
      const select = page.locator("select#timezone");
      await expect(select).toBeVisible();
      if ((await select.inputValue()) === zone) return;
      await select.selectOption(zone);
      await page.getByRole("button", { name: t("settings.save") }).click();
      await expect(page.getByText(t("settings.saved"))).toBeVisible();
    });

    for (const locale of ["en", "ar"] as const) {
      test(`shows a known instant in the zone (${locale})`, async ({
        page,
      }) => {
        await pinTimes(page, winter, winter);
        const text = shown[zone][locale];
        await expectLists(page, locale, [text, text]);
      });

      test(`both sides of each Cairo clock change (${locale})`, async ({
        page,
      }) => {
        const changes = await offsetChanges(page, "Africa/Cairo");
        // Egypt: forward from +2 to +3 in spring, back in autumn.
        expect(changes.map((c) => [c.before, c.after])).toEqual([
          [120, 180],
          [180, 120],
        ]);
        expect(await offsetChanges(page, "Asia/Riyadh")).toEqual([]);

        for (const change of changes) {
          const times = [change.at - 60_000, change.at];
          const offsets =
            zone === "Africa/Cairo"
              ? [change.before, change.after]
              : [180, 180];
          const texts: [string, string] = [
            await wallClock(page, locale, times[0], offsets[0]),
            await wallClock(page, locale, times[1], offsets[1]),
          ];
          const [first, second] = times.map((time) =>
            new Date(time).toISOString(),
          );
          await page.unrouteAll({ behavior: "wait" });
          await pinTimes(page, first, second);
          await expectLists(page, locale, texts);
        }
      });

      test(`the run page shows its times in the zone (${locale})`, async ({
        page,
      }) => {
        // An hour after `winter`, so the two times cannot be mixed up.
        const later = "2026-01-15T23:30:00Z";
        await pinTimes(page, winter, later);
        await pinRun(page, winter, later);
        await page.goto(`/${locale}/runs`);
        await page.locator("tbody").getByRole("link").first().click();
        await expect(page.getByRole("main").locator("time")).toHaveText([
          shown[zone][locale],
          await wallClock(
            page,
            locale,
            Date.parse(later),
            zone === "Africa/Cairo" ? 120 : 180,
          ),
        ]);
      });
    }
  });
}
