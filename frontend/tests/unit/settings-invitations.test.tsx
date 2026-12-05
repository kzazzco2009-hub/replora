import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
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
});
