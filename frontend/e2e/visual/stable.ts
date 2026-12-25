import type { BrowserContext } from "@playwright/test";
import { browserData } from "../support/browser-data";

const now = "2026-01-15T10:00:00Z";
const later = "2026-02-15T10:00:00Z";
const timestamp =
  /"(\w+)":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)"/g;

type Named = { display_name: string };

/** Two files uploaded together are stored in either order, so the list is shown by name. */
function byName(body: string) {
  const json = JSON.parse(body) as { items: Named[] };
  json.items.sort((a, b) => a.display_name.localeCompare(b.display_name));
  return JSON.stringify(json);
}

/**
 * Makes a screen the same on every run: the browser's clock is fixed, every timestamp the API
 * returns is rewritten to a known instant (expiry dates to a later one) and files are sorted.
 */
export async function stable(context: BrowserContext) {
  await context.clock.setFixedTime(new Date(now));
  await browserData(context);
  await context.route("**/api/v1/**", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    if (!response.headers()["content-type"]?.includes("json")) {
      return route.fulfill({ response });
    }
    let body = (await response.text()).replace(
      timestamp,
      (_, key: string) => `"${key}":"${key.includes("expires") ? later : now}"`,
    );
    if (/\/files(\?|$)/.test(route.request().url())) body = byName(body);
    await route.fulfill({ response, body });
  });
}
