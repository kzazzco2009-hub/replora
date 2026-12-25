import { expect, test } from "@playwright/test";

/** Fields React controls: what is typed into them before it runs would be thrown away. */
const FIELDS =
  "main :is(input:not([type=file]), select, textarea, [role=combobox]):enabled";
const PAGES = [
  "",
  "/runs",
  "/workflows",
  "/files",
  "/settings",
  "/settings/members",
  "/settings/security",
  "/settings/data",
  "/settings/delete-account",
];

for (const path of PAGES) {
  test(`${path || "/"}: nothing can be typed until it would be kept`, async ({
    page,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/en${path}`, { waitUntil: "commit" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(FIELDS)).toHaveCount(0);

    release();
    if (
      [
        "/runs",
        "/files",
        "/workflows",
        "/settings",
        "/settings/members",
      ].includes(path)
    )
      await expect(page.locator(FIELDS).first()).toBeEnabled();
  });
}
