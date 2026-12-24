import { expect, test } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

/** T10.7 on a phone: a new user's empty lists show their action without scrolling. */
test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 664 },
});
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  test(`empty files, runs and workflows each offer their action (${locale})`, async ({
    page,
  }) => {
    const t = translator(locale);
    const email = newEmail();
    await signUpAndVerify(page, locale, email, "New User");
    await signIn(page, locale, email, password);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));

    for (const [path, list] of [
      ["files", "fileList"],
      ["runs", "runHistory"],
      ["workflows", "workflowList"],
    ]) {
      await page.goto(`/${locale}/${path}`);
      const action = page
        .getByRole("main")
        .getByRole("link", { name: t(`${list}.emptyAction`) });
      await expect(action).toBeInViewport({ ratio: 1 });
      // Nothing in the page covers it, the bottom navigation included.
      await action.click({ trial: true });
      await action.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`/${locale}/new-run$`));
      // The URL changes before the page does: opening the next list too early cuts the move short.
      await expect(page.getByLabel(t("upload.browse"))).toBeAttached();
    }
  });
}
