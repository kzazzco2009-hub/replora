import { expect, test as setup } from "@playwright/test";
import { emailLink } from "./support/mail";
import { clearRateLimits } from "./support/rate-limits";
import { authStatePath } from "./support/run-dir";

const password = "Correct-Horse-Battery-9";

/** Creates the run's one shared user through the UI and saves its session. */
setup("register, verify and sign in the shared user", async ({ page }) => {
  clearRateLimits();
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Display name").fill("E2E User");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();

  await page.goto(await emailLink(email));
  await expect(
    page.getByRole("heading", { name: "Email verified" }),
  ).toBeVisible();

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Replora" })).toBeVisible();

  await page.context().storageState({ path: authStatePath() });
});
