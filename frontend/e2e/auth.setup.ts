import { expect, test as setup } from "@playwright/test";
import { clearRateLimits } from "./support/rate-limits";
import { authStatePath } from "./support/run-dir";
import { demo, seedDemoUser } from "./support/seed";

/** Seeds the run's one shared user, signs them in through the UI and saves the session. */
setup("seed and sign in the shared user", async ({ page }) => {
  seedDemoUser();
  clearRateLimits();

  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(demo.email);
  await page.getByLabel("Password").fill(demo.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Replora" })).toBeVisible();

  await page.context().storageState({ path: authStatePath() });
});
