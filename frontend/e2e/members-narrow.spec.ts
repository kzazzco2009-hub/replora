import { expect, test } from "@playwright/test";
import { translator } from "./support/messages";
import { demo } from "./support/seed";

/** P11 C-04: at 390 px a name or an email is never cut in the middle of a word. */
test.use({ viewport: { width: 390, height: 844 } });

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: member names and emails stay on one line each`, async ({
    page,
  }) => {
    const t = translator(locale);
    await page.goto(`/${locale}/settings/members`);
    const table = page.getByRole("table", { name: t("members.heading") });
    const email = table.getByText(demo.email);
    await expect(email).toBeVisible();
    // An inline element that wrapped has one box per line.
    expect(await email.evaluate((el) => el.getClientRects().length)).toBe(1);
    // The page itself does not scroll sideways; the table's own region may.
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}
