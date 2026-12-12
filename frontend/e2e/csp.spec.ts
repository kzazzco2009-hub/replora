import { expect, test, type Page } from "@playwright/test";
import { sharedSeed, steps, type Seed } from "./support/flow";
import { translator, type Locale } from "./support/messages";

/** S-61 and S-66: the headers, and pages that work under them. */
const production = Boolean(process.env.E2E_PRODUCTION);

/** Collects what must not happen: CSP violations, console errors and uncaught errors. */
async function watch(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.exposeFunction("reportViolation", (violation: string) =>
    problems.push(violation),
  );
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (
        window as unknown as { reportViolation: (text: string) => void }
      ).reportViolation(`CSP ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return problems;
}

/** Loads a page, checks its response headers and waits until it has settled. */
async function open(page: Page, path: string) {
  const response = await page.goto(path);
  const headers = response!.headers();
  const policy = headers["content-security-policy"];
  expect(policy).toMatch(
    /script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/,
  );
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("worker-src 'self'");
  expect(policy.includes("'unsafe-eval'")).toBe(!production);
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(Boolean(headers["strict-transport-security"])).toBe(production);
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator("h1, h2").first()).toBeVisible();
}

let data: Seed;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

for (const locale of ["en", "ar"] as Locale[]) {
  test(`sign-in loads under the CSP (${locale})`, async ({ page }) => {
    await page.context().clearCookies();
    const problems = await watch(page);
    await open(page, `/${locale}/sign-in`);
    expect(problems).toEqual([]);
  });

  test(`the main pages work under the CSP (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const t = translator(locale);
    const problems = await watch(page);
    for (const path of [
      "",
      "/workflows",
      "/settings",
      `/runs/${data.finished}/results`,
    ]) {
      await open(page, `/${locale}${path}`);
    }

    // A real upload (connect-src), then the template's two Selects.
    await open(page, `/${locale}/new-run`);
    const go = steps(page, locale);
    await go.upload();
    await go.describe();

    await open(page, `/${locale}/settings/delete-account`);
    await page.getByRole("button", { name: t("account.open") }).click();
    await expect(page.getByRole("dialog")).toBeVisible();

    expect(problems).toEqual([]);
  });
}

// The control for the tests above: the policy is enforced and a violation is seen.
test("an inline event handler is blocked and reported", async ({ page }) => {
  const problems = await watch(page);
  await open(page, "/en");
  await page.evaluate(() => {
    document.body.setAttribute("onclick", "window.inlineRan = true");
    document.body.click();
  });
  await expect
    .poll(() => problems.join("\n"))
    .toContain("CSP script-src-attr inline");
  expect(await page.evaluate(() => "inlineRan" in window)).toBe(false);
});

for (const path of ["/robots.txt", "/sitemap.xml", "/en/no.such.page"]) {
  test(`${path} cannot be framed or sniffed`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });
}

// Outside the proxy's matcher the static header applies: nothing may load, nothing may frame.
for (const path of ["/robots.txt", "/sitemap.xml"]) {
  test(`${path} gets the static fallback policy`, async ({ request }) => {
    const policy = (await request.get(path)).headers()[
      "content-security-policy"
    ];
    expect(policy).toBe("default-src 'none'; frame-ancestors 'none'");
  });
}
