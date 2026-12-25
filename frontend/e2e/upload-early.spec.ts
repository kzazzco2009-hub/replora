import path from "node:path";
import { expect, test } from "@playwright/test";
import { translator } from "./support/messages";

/** The picker is in the server's HTML: a file picked before the scripts run must not get lost. */
test("a file picked before the scripts arrive is uploaded", async ({
  page,
}) => {
  const t = translator("en");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/en/new-run", { waitUntil: "commit" });
  await page
    .getByLabel(t("upload.browse"))
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "orders.csv"));
  release();
  await expect(page.getByRole("main")).toContainText(
    t("upload.ready", { type: "CSV" }),
  );
});
