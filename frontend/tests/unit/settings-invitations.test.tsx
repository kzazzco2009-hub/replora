import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { invitations, resetInvitations } from "../msw/handlers/invitations";
import { resetMembers } from "../msw/handlers/members";
import { resetScenarios, setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const OWNER_ID = "01937a5e-7f00-7000-8000-000000000601";
const ADMIN_ID = "01937a5e-7f00-7000-8000-000000000602";
const MEMBER_ID = "01937a5e-7f00-7000-8000-000000000603";

const { meState } = vi.hoisted(() => ({
  meState: {
    id: "01937a5e-7f00-7000-8000-000000000601",
    role: "owner" as "owner" | "admin" | "member" | "viewer",
  },
}));

vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    isPending: false,
    data: { id: meState.id, memberships: [{ id: "ws-1", role: meState.role }] },
  }),
}));

function asOwner() {
  meState.id = OWNER_ID;
  meState.role = "owner";
}
function asAdmin() {
  meState.id = ADMIN_ID;
  meState.role = "admin";
}
function asNonManager() {
  meState.id = MEMBER_ID;
  meState.role = "member";
}

let restorePolyfills: () => void;

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  restorePolyfills = installSelectJsdomPolyfills();
});

afterEach(() => {
  resetScenarios();
  resetMembers();
  resetInvitations();
  asOwner();
  restorePolyfills();
});

function renderPage(dir: "ltr" | "rtl", messages: typeof en) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <div dir={dir}>
      <NextIntlClientProvider
        locale={dir === "rtl" ? "ar" : "en"}
        messages={messages}
      >
        <QueryClientProvider client={client}>
          <MembersPage />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>,
  );
}

describe.each([
  { dir: "ltr", messages: en },
  { dir: "rtl", messages: ar },
] as const)("Invitations section (dir=$dir)", ({ dir, messages }) => {
  const { invitations: i } = messages;

  async function fillInviteForm(email: string) {
    fireEvent.change(screen.getByLabelText(i.inviteEmailLabel), {
      target: { value: email },
    });
  }

  function submitInvite() {
    fireEvent.click(screen.getByRole("button", { name: i.inviteSubmit }));
  }

  function cancelButtonFor(email: string) {
    return screen.getByRole("button", {
      name: i.cancelFor.replace("{email}", email),
    });
  }

  it("lists invitations with their email, role and status", async () => {
    renderPage(dir, messages);

    expect(await screen.findByText("pending@example.com")).toBeTruthy();
    expect(screen.getByText(i.statuses.pending)).toBeTruthy();
    expect(screen.getByText("revoked@example.com")).toBeTruthy();
    expect(screen.getByText(i.statuses.revoked)).toBeTruthy();
  });

  it("shows the empty state when there are no invitations", async () => {
    setScenario("invitations_list", "EMPTY");
    renderPage(dir, messages);

    expect(await screen.findByText(i.empty)).toBeTruthy();
  });

  it("shows a localized error with retry, never raw detail", async () => {
    setScenario("invitations_list", "RATE_LIMITED");
    renderPage(dir, messages);

    expect(
      await screen.findByText(messages.errors.problem.RATE_LIMITED),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();

    setScenario("invitations_list", "ok");
    fireEvent.click(
      screen.getByRole("button", { name: messages.runReview.retry }),
    );

    expect(await screen.findByText("pending@example.com")).toBeTruthy();
  });

  it("gives an admin the invite form too", async () => {
    asAdmin();
    renderPage(dir, messages);

    await screen.findByText("pending@example.com");
    expect(screen.getByLabelText(i.inviteEmailLabel)).toBeTruthy();
    expect(screen.getByRole("button", { name: i.inviteSubmit })).toBeTruthy();
  });

  it("hides the invitations section from a non-manager", async () => {
    asNonManager();
    renderPage(dir, messages);

    await screen.findByText(messages.members.manageNote);
    expect(screen.queryByText(i.heading)).toBeNull();
  });

  it("sends the invite, clears the form and refreshes the list on success", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("new-invite@example.com");
    submitInvite();

    await screen.findByText(i.inviteSuccess);
    expect(
      (screen.getByLabelText(i.inviteEmailLabel) as HTMLInputElement).value,
    ).toBe("");
    expect(await screen.findByText("new-invite@example.com")).toBeTruthy();
    expect(
      invitations.some((inv) => inv.email === "new-invite@example.com"),
    ).toBe(true);
  });

  it("requires an email before submitting", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    submitInvite();

    expect(
      await screen.findByText(messages.errors.validation.MISSING),
    ).toBeTruthy();
  });

  it("rejects a badly formed email before submitting", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("not-an-email");
    submitInvite();

    expect(
      await screen.findByText(messages.errors.validation.INVALID_EMAIL),
    ).toBeTruthy();
  });

  it("maps a 403 on invite to the permission-denied message, never the detail", async () => {
    asOwner();
    setScenario("invitations_invite", "PERMISSION_DENIED");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("new-invite@example.com");
    submitInvite();

    expect(await screen.findByText(i.permissionDenied)).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("maps a 422 on invite to the field-level email message, never the detail", async () => {
    asOwner();
    setScenario("invitations_invite", "VALIDATION_FAILED");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("new-invite@example.com");
    submitInvite();

    expect(
      await screen.findByText(messages.errors.validation.INVALID_EMAIL),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("shows a retry-after message for a 429 on invite, never the detail", async () => {
    asOwner();
    setScenario("invitations_invite", "RATE_LIMITED");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("new-invite@example.com");
    submitInvite();

    expect(
      await screen.findByText(i.rateLimitedSeconds.replace("{seconds}", "30")),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("shows a generic fallback for a network error on invite", async () => {
    asOwner();
    setScenario("invitations_invite", "NETWORK_ERROR");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("new-invite@example.com");
    submitInvite();

    expect(await screen.findByText(messages.errors.generic)).toBeTruthy();
  });

  it('sends role "viewer" when Viewer is selected', async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(await screen.findByLabelText(i.inviteRoleLabel));
    fireEvent.click(
      await screen.findByRole("option", {
        name: messages.members.roles.viewer,
      }),
    );
    await fillInviteForm("viewer-invite@example.com");
    submitInvite();

    await screen.findByText(i.inviteSuccess);
    expect(invitations.at(-1)?.role).toBe("viewer");
  });

  it("shows the cancel action only on pending invitations", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    expect(cancelButtonFor("pending@example.com")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: i.cancelFor.replace("{email}", "revoked@example.com"),
      }),
    ).toBeNull();
  });

  it("dismisses the cancel dialog without change and restores focus", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    const opener = cancelButtonFor("pending@example.com");
    fireEvent.click(opener);
    expect(
      await screen.findByRole("heading", { name: i.cancelTitle }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: i.keepInvitation }));

    expect(screen.queryByRole("heading", { name: i.cancelTitle })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(invitations.some((inv) => inv.email === "pending@example.com")).toBe(
      true,
    );
  });

  it("cancels the invitation, announces and refreshes the list", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );

    await screen.findByText(i.cancelled);
    await waitFor(() =>
      expect(screen.queryByText("pending@example.com")).toBeNull(),
    );
    expect(invitations.some((inv) => inv.email === "pending@example.com")).toBe(
      false,
    );
  });

  it("treats a 404 on cancel as already done", async () => {
    asOwner();
    setScenario("invitations_revoke", "NOT_FOUND");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );

    await screen.findByText(i.cancelled);
    expect(screen.queryByRole("heading", { name: i.cancelTitle })).toBeNull();
  });

  it("maps a 403 on cancel to the permission-denied message, keeping the dialog open", async () => {
    asOwner();
    setScenario("invitations_revoke", "PERMISSION_DENIED");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );

    expect(await screen.findByText(i.permissionDenied)).toBeTruthy();
    expect(
      await screen.findByRole("heading", { name: i.cancelTitle }),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("shows a retry-after message for a 429 on cancel, keeping the dialog open", async () => {
    asOwner();
    setScenario("invitations_revoke", "RATE_LIMITED");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );

    expect(
      await screen.findByText(i.rateLimitedSeconds.replace("{seconds}", "30")),
    ).toBeTruthy();
    expect(
      await screen.findByRole("heading", { name: i.cancelTitle }),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("shows a generic fallback for a network error on cancel", async () => {
    asOwner();
    setScenario("invitations_revoke", "NETWORK_ERROR");
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );

    expect(await screen.findByText(messages.errors.generic)).toBeTruthy();
    expect(
      await screen.findByRole("heading", { name: i.cancelTitle }),
    ).toBeTruthy();
  });

  it("clears a stale cancel error when the dialog reopens for a different invitation", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("pending@example.com");

    await fillInviteForm("second-pending@example.com");
    submitInvite();
    await screen.findByText("second-pending@example.com");

    setScenario("invitations_revoke", "PERMISSION_DENIED");
    fireEvent.click(cancelButtonFor("pending@example.com"));
    fireEvent.click(
      await screen.findByRole("button", { name: i.cancelConfirm }),
    );
    expect(await screen.findByText(i.permissionDenied)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: i.keepInvitation }));
    fireEvent.click(cancelButtonFor("second-pending@example.com"));

    expect(screen.queryByText(i.permissionDenied)).toBeNull();
  });
});
