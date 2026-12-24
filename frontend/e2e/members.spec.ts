import { expect, test, type Page } from "@playwright/test";
import { newEmail, password, signIn, signUpAndVerify } from "./support/auth";
import { emailLink } from "./support/mail";
import { translator, type Locale } from "./support/messages";
import { clearRateLimits } from "./support/rate-limits";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(clearRateLimits);

/** Invites an address as a viewer from the members page. */
async function invite(owner: Page, locale: Locale, email: string) {
  const t = translator(locale);
  await owner.goto(`/${locale}/settings/members`);
  await owner.getByLabel(t("invitations.inviteEmailLabel")).fill(email);
  await owner
    .getByRole("combobox", { name: t("invitations.inviteRoleLabel") })
    .click();
  await owner.getByRole("option", { name: t("members.roles.viewer") }).click();
  await owner
    .getByRole("button", { name: t("invitations.inviteSubmit") })
    .click();
  await expect(
    owner
      .getByRole("table", { name: t("invitations.heading") })
      .getByRole("row", { name: new RegExp(email) }),
  ).toContainText(t("invitations.statuses.pending"));
}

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

    await invite(owner, locale, guestEmail);
    const invitations = owner.getByRole("table", {
      name: t("invitations.heading"),
    });
    await guest.goto(await emailLink(guestEmail, "invite"));
    await guest
      .getByRole("button", { name: t("invitations.acceptSubmit") })
      .click();
    await expect(guest).toHaveURL(new RegExp(`/${locale}$`));

    // The guest's role opens the members page to read, never to manage (T10.U2).
    await guest.goto(`/${locale}/settings/members`);
    await expect(guest.getByText(t("members.manageNote"))).toBeVisible();
    await expect(
      guest.getByRole("button", { name: t("members.remove") }),
    ).toHaveCount(0);
    await expect(
      guest.getByLabel(t("invitations.inviteEmailLabel")),
    ).toHaveCount(0);
    await guest.goto(`/${locale}/new-run`);
    await expect(
      guest.getByRole("heading", { level: 1, name: t("viewer.newRunTitle") }),
    ).toBeVisible();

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

  test(`a cancelled invitation link no longer works (${locale})`, async ({
    page,
  }) => {
    const owner = newEmail();
    const invited = newEmail();
    await signUpAndVerify(page, locale, owner, "Owner User");
    await signIn(page, locale, owner, password);
    await expect(page).toHaveURL(new RegExp(`/${locale}$`));
    await invite(page, locale, invited);
    const row = page
      .getByRole("table", { name: t("invitations.heading") })
      .getByRole("row", { name: new RegExp(invited) });
    await row.getByRole("button").click();
    await page
      .getByRole("dialog", { name: t("invitations.cancelTitle") })
      .getByRole("button", { name: t("invitations.cancelConfirm") })
      .click();
    await expect(page.getByText(t("invitations.cancelled"))).toBeVisible();

    await page.goto(await emailLink(invited, "invite"));
    await page
      .getByRole("button", { name: t("invitations.acceptSubmit") })
      .click();
    await expect(
      page.getByText(t("errors.problem.TOKEN_INVALID")),
    ).toBeVisible();
  });
}
