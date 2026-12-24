import { expect, test } from "@playwright/test";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";
import { demo } from "./support/seed";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** Holds matching requests until `release` is called. */
function gate() {
  let release = () => {};
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`sign-in always shows where it is (${locale})`, async ({ page }) => {
    const scripts = gate();
    await page.route("**/_next/**/*.js*", async (route) => {
      await scripts.opened;
      await route.continue();
    });
    const home = gate();
    let homeRequested = false;
    await page.route(
      (url) => url.pathname === `/${locale}`,
      async (route) => {
        homeRequested = true;
        await home.opened;
        await route.continue();
      },
    );

    // Typed before the scripts arrive: neither click nor Enter can send it.
    await page.goto(`/${locale}/sign-in`, { waitUntil: "commit" });
    await page.getByLabel(t("auth.signIn.emailLabel")).fill(demo.email);
    const password = page.getByLabel(t("auth.signIn.passwordLabel"), {
      exact: true,
    });
    await password.fill(demo.password);
    const submit = page.locator('form button[type="submit"]');
    await expect(submit).toBeDisabled();
    await password.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in$`));

    // The same text signs in once React has loaded.
    scripts.release();
    await submit.click();

    // Signed in, next page still loading: the button keeps saying so.
    await expect.poll(() => homeRequested).toBe(true);
    await expect(submit).toHaveText(t("auth.signIn.submitPending"));
    await expect(submit).toBeDisabled();

    home.release();
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
  });
}

/** The other signed-out forms: the fields to type, and the request they must reach. */
const forms = {
  "sign-up": {
    query: "",
    submit: "auth.signUp.submit",
    endpoint: "/api/v1/auth/register",
    fields: {
      "auth.signUp.emailLabel": ["email", "early@example.com"],
      "auth.signUp.displayNameLabel": ["display_name", "Early Typist"],
      "auth.signUp.passwordLabel": ["password", "Correct-Horse-Battery-9"],
    },
  },
  "forgot-password": {
    query: "",
    submit: "auth.forgotPassword.submit",
    endpoint: "/api/v1/auth/password/forgot",
    fields: {
      "auth.forgotPassword.emailLabel": ["email", "early@example.com"],
    },
  },
  "reset-password": {
    query: "?token=not-a-real-token",
    submit: "auth.resetPassword.submit",
    endpoint: "/api/v1/auth/password/reset",
    fields: {
      "auth.resetPassword.passwordLabel": [
        "password",
        "Correct-Horse-Battery-9",
      ],
    },
  },
  mfa: {
    query: "",
    submit: "auth.mfa.submit",
    endpoint: "/api/v1/auth/mfa/challenge",
    fields: { "auth.mfa.codeLabel": ["code", "123456"] },
  },
} as const;

for (const [name, form] of Object.entries(forms)) {
  test(`${name}: text typed before the scripts load is kept and sent, never put in the URL`, async ({
    page,
  }) => {
    const t = translator("en");
    const scripts = gate();
    await page.route("**/_next/**/*.js*", async (route) => {
      await scripts.opened;
      await route.continue();
    });
    const url = `/en/${name}${form.query}`;
    await page.goto(url, { waitUntil: "commit" });
    const entries = Object.entries(form.fields);
    for (const [label, [, value]] of entries)
      await page.getByLabel(t(label), { exact: true }).fill(value);
    const submit = page.locator('form button[type="submit"]');
    await expect(submit).toBeDisabled();
    await expect(page.locator("form")).toHaveAttribute("method", "post");
    await page
      .getByLabel(t(entries.at(-1)![0]), { exact: true })
      .press("Enter");
    await expect(page).toHaveURL(new RegExp(`${RegExp.escape(url)}$`));

    const sent = page.waitForRequest((request) =>
      request.url().endsWith(form.endpoint),
    );
    scripts.release();
    await submit.click();
    expect((await sent).postDataJSON()).toMatchObject(
      Object.fromEntries(entries.map(([, [key, value]]) => [key, value])),
    );
  });
}
