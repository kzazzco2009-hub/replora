import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { resetMembers } from "../msw/handlers/members";
import { resetScenarios, setScenario } from "../msw/scenarios";
import { installSelectJsdomPolyfills } from "./select-jsdom-polyfills";

const OWNER_ID = "01937a5e-7f00-7000-8000-000000000601";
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
  const { invitations: i, members: m } = messages;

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

  it("hides the invitations section from a non-manager", async () => {
    asNonManager();
    renderPage(dir, messages);

    await screen.findByText(m.manageNote);
    expect(screen.queryByText(i.heading)).toBeNull();
  });
});
