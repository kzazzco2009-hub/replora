import { expect, test, type Page, type Response } from "@playwright/test";

/**
 * T19.F4: what the browser may cache. Values come from docs/plan.md (Browser caching) and
 * docs/frontend/plan.md: fingerprinted static assets are immutable, fonts are self-hosted,
 * pages and user data are never cached publicly, the operation registry is public for an hour.
 * Only a production build sends these (`E2E_PRODUCTION=1 pnpm test:e2e cache-headers`).
 */
test.skip(!process.env.E2E_PRODUCTION, "needs a production build");

const immutable = "public, max-age=31536000, immutable";
const cacheControl = (response: Response) =>
  response.headers()["cache-control"] ?? "";

/** Everything the page loads while it settles. */
async function load(page: Page, path: string) {
  const responses: Response[] = [];
  page.on("response", (response) => responses.push(response));
  const main = await page.goto(path);
  await page.waitForLoadState("networkidle");
  return { main: main!, responses };
}

test("fingerprinted assets are immutable and nothing leaves the origin", async ({
  page,
}) => {
  const { responses } = await load(page, "/en");
  const assets = responses.filter((r) => r.url().includes("/_next/static/"));
  const kinds = new Set(
    assets.map((r) => /\.(js|css|woff2)$/.exec(r.url())?.[1]),
  );
  expect([...kinds]).toEqual(expect.arrayContaining(["js", "css", "woff2"]));
  for (const asset of assets) {
    expect(cacheControl(asset), asset.url()).toBe(immutable);
  }
  const origins = new Set(responses.map((r) => new URL(r.url()).origin));
  expect([...origins]).toEqual(["http://localhost:3000"]);
});

for (const path of ["/en/sign-in", "/en", "/ar/runs"]) {
  test(`${path} is not cached publicly`, async ({ page }) => {
    if (path === "/en/sign-in") await page.context().clearCookies();
    const { main } = await load(page, path);
    expect(main.status()).toBe(200);
    const value = cacheControl(main);
    expect(value).not.toBe("");
    expect(value).not.toContain("public");
    expect(value).not.toMatch(/max-age=[1-9]/);
  });
}

test("the API's user data is private and revalidated, the registry is public", async ({
  request,
}) => {
  const me = await request.get("/api/v1/auth/me");
  expect(me.status()).toBe(200);
  expect(me.headers()["cache-control"]).toBe("private, no-cache");
  expect(me.headers()["etag"]).toBeTruthy();

  const workspace = (await me.json()).memberships[0].id;
  const files = await request.get(`/api/v1/workspaces/${workspace}/files`);
  expect(files.headers()["cache-control"]).toBe("private, no-cache");

  const operations = await request.get("/api/v1/operations");
  expect(operations.headers()["cache-control"]).toContain("public");
  expect(operations.headers()["cache-control"]).toContain("max-age=3600");
});
