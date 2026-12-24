import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  newEmail,
  password,
  signIn,
  signOut,
  signUpAndVerify,
} from "./support/auth";
import { sharedSeed, type Seed } from "./support/flow";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { currentStep, totpAt } from "./support/totp";
import { demo } from "./support/seed";

/**
 * S-63: no tokens in JavaScript. The auth cookies are HttpOnly, and the page keeps only
 * non-sensitive UI state in `localStorage` and `sessionStorage`.
 *
 * The allowlist is every storage key the code writes (grep `localStorage|sessionStorage` in
 * src). Any other key fails the test, so a new one is a conscious decision.
 */
const allowed = {
  local: ["replora.digits", "replora:onboarding-dismissed"],
  session: ["replora.profileSavedLocale"],
};
/** The wizard keeps `replora.new-run.<workspace id>`: ids only, no secret (`wizard-state.ts`). */
const allowedPrefix = { local: [], session: ["replora.new-run."] };
const isAllowed = (area: "local" | "session", key: string) =>
  allowed[area].includes(key) ||
  allowedPrefix[area].some((prefix) => key.startsWith(prefix));

/** The cookies the server sets as HttpOnly; `replora_csrf` is readable on purpose (see below). */
const httpOnlyCookies = [
  "replora_access",
  "replora_refresh",
  "replora_mfa_challenge",
];
const jwtShaped = /[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const emailShaped = /[^\s@"']+@[^\s@"']+\.[^\s@"']+/;

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

let data: Seed;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

type Entries = Record<string, string>;

async function readStorage(page: Page) {
  return page.evaluate(() => {
    const read = (area: Storage) =>
      Object.fromEntries(
        Array.from({ length: area.length }, (_, i) => area.key(i)!).map(
          (key) => [key, area.getItem(key) ?? ""],
        ),
      );
    return { local: read(localStorage), session: read(sessionStorage) };
  });
}

/** Cookie values must not turn up in storage, and no value may look like a secret. */
async function expectCleanStorage(
  page: Page,
  context: BrowserContext,
  secrets: string[],
) {
  const cookies = await context.cookies();
  const values = [
    ...cookies
      .map((cookie) => cookie.value)
      .filter((value) => value.length > 7),
    ...secrets,
  ];
  const storage = await readStorage(page);
  for (const area of ["local", "session"] as const) {
    const entries: Entries = storage[area];
    for (const key of Object.keys(entries)) {
      expect(
        isAllowed(area, key),
        `unexpected ${area}Storage key "${key}"`,
      ).toBe(true);
    }
    for (const [key, value] of Object.entries(entries)) {
      const where = `${area}Storage "${key}"`;
      expect(jwtShaped.test(value), `${where} looks like a JWT`).toBe(false);
      expect(emailShaped.test(value), `${where} holds an address`).toBe(false);
      for (const secret of values) {
        expect(value, `${where} holds a secret`).not.toContain(secret);
      }
    }
  }
}

/** `document.cookie` lists the readable cookies only: none of the HttpOnly ones. */
async function readableCookieNames(page: Page) {
  const jar = await page.evaluate(() => document.cookie);
  return jar
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter(Boolean);
}

async function expectHttpOnlyHidden(page: Page, context: BrowserContext) {
  const names = await readableCookieNames(page);
  for (const name of httpOnlyCookies) expect(names).not.toContain(name);
  const jar = await page.evaluate(() => document.cookie);
  for (const cookie of await context.cookies()) {
    if (cookie.httpOnly) expect(jar).not.toContain(cookie.value);
  }
}

test("signed in, the storage holds no secret and the auth cookies are HttpOnly", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await signIn(page, "en", demo.email, demo.password);
  await expect(page).toHaveURL(/\/en$/);
  await page.waitForLoadState("networkidle");

  const secrets = [demo.password, demo.email];
  await expectCleanStorage(page, context, secrets);

  for (const path of [
    "",
    `/runs/${data.review}/review`,
    `/runs/${data.finished}`,
    `/runs/${data.finished}/results`,
    "/settings",
  ]) {
    await page.goto(`/en${path}`);
    await page.waitForLoadState("networkidle");
    await expectCleanStorage(page, context, secrets);
    await expectHttpOnlyHidden(page, context);
  }

  // Open the wizard with a file, so its `sessionStorage` key is there for the check (S-63, G2).
  await page.goto("/en/new-run");
  await page
    .getByLabel(translator("en")("upload.browse"))
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "orders.csv"));
  await expect(
    page.getByRole("listitem").filter({ hasText: "orders.csv" }),
  ).toContainText(translator("en")("upload.ready", { type: "CSV" }));
  const stored = await readStorage(page);
  expect(
    Object.keys(stored.session).some((key) =>
      key.startsWith("replora.new-run."),
    ),
    "the wizard saved its state",
  ).toBe(true);
  await expectCleanStorage(page, context, secrets);

  const cookies = new Map((await context.cookies()).map((c) => [c.name, c]));
  for (const name of ["replora_access", "replora_refresh"]) {
    expect(cookies.get(name), `${name} is set`).toBeDefined();
    expect(cookies.get(name)!.httpOnly, `${name} is HttpOnly`).toBe(true);
    expect(cookies.get(name)!.sameSite).toBe("Lax");
  }
  // The CSRF cookie is the double-submit token the client echoes in `X-CSRF-Token`
  // (backend/app/api/csrf.py, `httponly=False`; src/lib/api/csrf.ts reads it). It is not a
  // credential: it only matters together with the HttpOnly session cookies.
  expect(cookies.get("replora_csrf")?.httpOnly).toBe(false);
  expect(await readableCookieNames(page)).toContain("replora_csrf");
});

test("the MFA challenge cookie is HttpOnly and not in the storage", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const t = translator("en");
  const email = newEmail();
  await signUpAndVerify(page, "en", email, "Storage User");
  await signIn(page, "en", email, password);
  await expect(page).toHaveURL(/\/en$/);

  await page.goto("/en/settings/security");
  await page.getByRole("button", { name: t("security.enable") }).click();
  const key = await page
    .getByRole("heading", { name: t("security.setupKey") })
    .locator("xpath=following-sibling::bdi[1]")
    .innerText();
  await page
    .getByLabel(t("auth.mfa.codeLabel"))
    .fill(totpAt(key, currentStep()));
  await page.getByRole("button", { name: t("security.confirm") }).click();
  await expect(page.getByText(t("security.enabled"))).toBeVisible();
  await signOut(page, "en", "Storage User");

  await signIn(page, "en", email, password);
  await expect(page).toHaveURL(/\/en\/mfa/);
  await page.waitForLoadState("networkidle");

  const challenge = (await context.cookies()).find(
    (cookie) => cookie.name === "replora_mfa_challenge",
  );
  expect(challenge, "the challenge cookie is set").toBeDefined();
  expect(challenge!.httpOnly).toBe(true);
  expect(challenge!.sameSite).toBe("Lax");
  await expectHttpOnlyHidden(page, context);
  await expectCleanStorage(page, context, [password, email, key]);
});
