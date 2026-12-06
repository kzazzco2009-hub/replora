import { expect, test } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { emailLink } from "./support/mail";
import { translator } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

for (const locale of ["en", "ar"] as const) {
  const t = translator(locale);

  test(`invite, accept through the mail link, see the role, remove (${locale})`, async ({
    page: owner,
    browser,
  }) => {
    const ownerEmail = newEmail();
    const guestEmail = newEmail();
    const guest = await (await browser.newContext()).newPage();

    await signUpAndVerify(owner, locale, ownerEmail, "Owner User");
    await signUpAndVerify(guest, locale, guestEmail, "Guest User");
    await signIn(owner, locale, ownerEmail, password);
    await signIn(guest, locale, guestEmail, password);
    await expect(guest).toHaveURL(new RegExp(`/${locale}$`));

    await owner.goto(`/${locale}/settings/members`);
    await owner.getByLabel(t("invitations.inviteEmailLabel")).fill(guestEmail);
    await owner
      .getByRole("combobox", { name: t("invitations.inviteRoleLabel") })
      .click();
    await owner
      .getByRole("option", { name: t("members.roles.viewer") })
      .click();
    await owner
      .getByRole("button", { name: t("invitations.inviteSubmit") })
      .click();
    const invitations = owner.getByRole("table", {
      name: t("invitations.heading"),
    });
    await expect(
      invitations.getByRole("row", { name: new RegExp(guestEmail) }),
    ).toContainText(t("invitations.statuses.pending"));

    await guest.goto(await emailLink(guestEmail, "invite"));
    await guest
      .getByRole("button", { name: t("invitations.acceptSubmit") })
      .click();
    await expect(guest).toHaveURL(new RegExp(`/${locale}$`));

    await owner.reload();
    await expect(
      invitations.getByRole("row", { name: new RegExp(guestEmail) }),
    ).toContainText(t("invitations.statuses.accepted"));
    const members = owner.getByRole("table", { name: t("members.heading") });
    const row = members.getByRole("row", { name: new RegExp(guestEmail) });
    await expect(row).toContainText(t("members.roles.viewer"));

    await row.getByRole("button", { name: t("members.remove") }).click();
    await owner
      .getByRole("dialog", { name: t("members.removeTitle") })
      .getByRole("button", { name: t("members.removeConfirm") })
      .click();
    await expect(owner.getByText(t("members.removed"))).toBeVisible();
    await expect(row).toHaveCount(0);
  });
}
