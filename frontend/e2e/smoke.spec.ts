import { expect, test } from "@playwright/test";

test("the signed-in user lands on the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole("heading", { name: "Replora" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recent runs" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "New reconciliation" }),
  ).toBeVisible();
});
