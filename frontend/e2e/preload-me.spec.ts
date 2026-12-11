import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { apiLogPath } from "./support/run-dir";

/** The API's own log, so a preload the browser did not reuse shows as a second request. */
const meRequests = () =>
  readFileSync(apiLogPath(), "utf8")
    .split("\n")
    .filter((line) => line.includes('"path": "/api/v1/auth/me"')).length;

for (const locale of ["en", "ar"] as const) {
  test(`the preloaded account is the one the app uses (${locale})`, async ({
    page,
  }) => {
    const before = meRequests();
    await page.goto(`/${locale}`);
    await expect(
      page.locator('head link[rel="preload"][href="/api/v1/auth/me"]'),
    ).toHaveCount(1);
    await expect(
      page.getByRole("banner").getByText("Demo", { exact: true }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(meRequests() - before).toBe(1);
  });
}
