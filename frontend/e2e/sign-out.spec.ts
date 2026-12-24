import { expect, test } from "@playwright/test";
import {
  newEmail,
  password,
  signIn,
  signOut,
  signUpAndVerify,
} from "./support/auth";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

test("signing out on a slow connection never says the session expired", async ({
  page,
}) => {
  const t = translator("en");
  const email = newEmail();
  await signUpAndVerify(page, "en", email, "Leaving User");
  await signIn(page, "en", email, password);
  await expect(page).toHaveURL(/\/en$/);
  await page.goto("/en/settings/security");
  await expect(
    page.getByRole("heading", { level: 1, name: t("security.heading") }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The sign-in page takes a while: the old page is still on screen meanwhile.
  await page.route(/\/en\/sign-in/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.continue();
  });
  await signOut(page, "en", "Leaving User");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await expect(page.getByText(t("errors.problem.UNAUTHENTICATED"))).toHaveCount(
    0,
  );
});
