import type { BrowserContext, Page } from "@playwright/test";

/**
 * Pages arrive with their data from the server, which a test's faked API replies cannot reach.
 * This limits the access cookie to the API, so a page request comes without it and the page
 * loads its data from the browser, as it does when the access token has expired.
 */
export async function browserData(target: Page | BrowserContext) {
  const context = "context" in target ? target.context() : target;
  const access = (await context.cookies()).filter(
    ({ name }) => name === "replora_access",
  );
  await context.clearCookies({ name: "replora_access" });
  await context.addCookies(
    access.map((cookie) => ({ ...cookie, path: "/api" })),
  );
}
