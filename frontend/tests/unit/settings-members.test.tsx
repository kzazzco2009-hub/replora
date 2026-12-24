import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { members, resetMembers, secondAdmin } from "../msw/handlers/members";
import { resetScenarios, setScenario } from "../msw/scenarios";
import { server } from "../msw/server";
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
function asNonManager(role: "member" | "viewer") {
  meState.id = MEMBER_ID;
  meState.role = role;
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
] as const)("Members page (dir=$dir)", ({ dir, messages }) => {
  const { members: m } = messages;

  it("lists the members with their role, name and email", async () => {
    renderPage(dir, messages);

    await screen.findByText(members[0].display_name);
    const table = within(screen.getByRole("table", { name: m.heading }));
    expect(table.getByText(members[0].email)).toBeTruthy();
    expect(table.getByText(m.roles.owner)).toBeTruthy();
    expect(table.getByText(members[1].display_name)).toBeTruthy();
    expect(await table.findByText(m.roles.admin)).toBeTruthy();
  });

  it("keeps names and emails whole: the table scrolls, the words do not break (P11 C-04)", async () => {
    renderPage(dir, messages);

    await screen.findByText(members[0].display_name);
    const table = within(screen.getByRole("table", { name: m.heading }));
    expect(table.getByText(members[0].email).className).toContain(
      "whitespace-nowrap",
    );
    for (const cell of [
      table.getByText(members[0].display_name),
      table.getByText(members[0].email),
    ])
      expect(cell.className).not.toContain("wrap-anywhere");
  });

  it("shows the empty state when there are no members", async () => {
    setScenario("members_list", "EMPTY");
    renderPage(dir, messages);

    expect(await screen.findByText(m.empty)).toBeTruthy();
  });

  it("shows a localized error with retry, never raw detail", async () => {
    setScenario("members_list", "RATE_LIMITED");
    renderPage(dir, messages);

    const alert = await screen.findByText(messages.errors.problem.RATE_LIMITED);
    expect(alert).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();

    setScenario("members_list", "ok");
    fireEvent.click(
      screen.getByRole("button", { name: messages.runReview.retry }),
    );

    expect(await screen.findByText(members[0].display_name)).toBeTruthy();
  });

  function memberRoleSelect() {
    const nameCell = screen.getByText("Member Mona منى");
    const row = nameCell.closest("tr");
    if (!row) throw new Error("Row not found");
    return within(row).findByRole("combobox", { name: m.changeRole });
  }

  it("owners can change a member's role, sending the right PATCH body", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");

    fireEvent.click(await memberRoleSelect());
    fireEvent.click(
      await screen.findByRole("option", { name: m.roles.viewer }),
    );

    await screen.findByText(m.roleUpdated);
    expect(members.find((member) => member.user_id === MEMBER_ID)?.role).toBe(
      "viewer",
    );
  });

  it("removes a member only after the dialog is confirmed", async () => {
    asOwner();
    renderPage(dir, messages);

    const nameCell = await screen.findByText("Member Mona منى");
    const row = nameCell.closest("tr");
    if (!row) throw new Error("Row not found");
    fireEvent.click(within(row).getByRole("button", { name: m.remove }));

    expect(
      await screen.findByRole("heading", { name: m.removeTitle }),
    ).toBeTruthy();
    expect(screen.getByText("member@example.com")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: m.removeConfirm }));

    await screen.findByText(m.removed);
    await waitFor(() =>
      expect(
        members.find((member) => member.user_id === MEMBER_ID),
      ).toBeUndefined(),
    );
  });

  it("does nothing when the removal dialog is cancelled", async () => {
    asOwner();
    renderPage(dir, messages);

    const nameCell = await screen.findByText("Member Mona منى");
    const row = nameCell.closest("tr");
    if (!row) throw new Error("Row not found");
    fireEvent.click(within(row).getByRole("button", { name: m.remove }));
    fireEvent.click(await screen.findByRole("button", { name: m.cancel }));

    expect(screen.queryByRole("heading", { name: m.removeTitle })).toBeNull();
    expect(
      members.find((member) => member.user_id === MEMBER_ID),
    ).toBeDefined();
  });

  it("gives the owner and the signed-in admin's own row no manage controls", async () => {
    asAdmin();
    renderPage(dir, messages);

    await screen.findByText(members[0].display_name);
    expect(
      screen.queryAllByRole("combobox", { name: m.changeRole }),
    ).toHaveLength(1);
    expect(screen.queryAllByRole("button", { name: m.remove })).toHaveLength(1);
  });

  it("hides the manage controls for an admin acting on another admin", async () => {
    asAdmin();
    setScenario("members_list", "TWO_ADMINS");
    renderPage(dir, messages);

    const row = (await screen.findByText(secondAdmin.display_name)).closest(
      "tr",
    );
    if (!row) throw new Error("Row not found");
    expect(within(row).queryByRole("combobox")).toBeNull();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("still lets the owner manage another admin's row", async () => {
    asOwner();
    setScenario("members_list", "TWO_ADMINS");
    renderPage(dir, messages);

    const row = (await screen.findByText(secondAdmin.display_name)).closest(
      "tr",
    );
    if (!row) throw new Error("Row not found");
    expect(
      within(row).getByRole("combobox", { name: m.changeRole }),
    ).toBeTruthy();
    expect(within(row).getByRole("button", { name: m.remove })).toBeTruthy();
  });

  it("shows a read-only view with a manage note for member/viewer roles", async () => {
    asNonManager("viewer");
    renderPage(dir, messages);

    await screen.findByText(members[0].display_name);
    expect(screen.getByText(m.manageNote)).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: m.changeRole })).toBeNull();
    expect(screen.queryByRole("button", { name: m.remove })).toBeNull();
  });

  it("maps a permission-denied role-change error to a neutral localized message", async () => {
    asOwner();
    setScenario("members_update", "PERMISSION_DENIED");
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");

    fireEvent.click(await memberRoleSelect());
    fireEvent.click(
      await screen.findByRole("option", { name: m.roles.viewer }),
    );

    expect(await screen.findByText(m.permissionDenied)).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("refreshes the list after a role change", async () => {
    asOwner();
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");

    fireEvent.click(await memberRoleSelect());
    fireEvent.click(await screen.findByRole("option", { name: m.roles.admin }));

    await waitFor(() =>
      expect(screen.getAllByText(m.roles.admin).length).toBe(2),
    );
  });

  function failRemoval() {
    server.use(
      http.delete("/api/v1/workspaces/:ws_id/members/:user_id", () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Too Many Requests",
            status: 429,
            code: "RATE_LIMITED",
            detail: "secret-detail",
          },
          { status: 429 },
        ),
      ),
    );
  }

  function openRemoveDialog() {
    const row = screen.getByText("Member Mona منى").closest("tr");
    if (!row) throw new Error("Row not found");
    fireEvent.click(within(row).getByRole("button", { name: m.remove }));
    return screen.findByRole("dialog");
  }

  async function changeRoleToViewer() {
    fireEvent.click(await memberRoleSelect());
    fireEvent.click(
      await screen.findByRole("option", { name: m.roles.viewer }),
    );
  }

  it("shows a removal error inside the open dialog, which stays open and can retry", async () => {
    failRemoval();
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");

    const dialog = await openRemoveDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: m.removeConfirm }),
    );
    const rateLimited = messages.errors.problem.RATE_LIMITED;
    expect(await within(dialog).findByText(rateLimited)).toBeTruthy();
    expect(screen.queryByText("secret-detail")).toBeNull();
    expect(screen.getByRole("dialog")).toBe(dialog);

    server.resetHandlers();
    fireEvent.click(
      within(dialog).getByRole("button", { name: m.removeConfirm }),
    );
    await screen.findByText(m.removed);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a role-change error on the page only", async () => {
    setScenario("members_update", "PERMISSION_DENIED");
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");

    await changeRoleToViewer();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(m.permissionDenied);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not let a role error hide a later removal error, and clears it on close", async () => {
    setScenario("members_update", "PERMISSION_DENIED");
    failRemoval();
    renderPage(dir, messages);
    await screen.findByText("Member Mona منى");
    await changeRoleToViewer();
    await screen.findByText(m.permissionDenied);

    const dialog = await openRemoveDialog();
    fireEvent.click(
      within(dialog).getByRole("button", { name: m.removeConfirm }),
    );
    const rateLimited = messages.errors.problem.RATE_LIMITED;
    expect(await within(dialog).findByText(rateLimited)).toBeTruthy();
    expect(within(dialog).queryByText(m.permissionDenied)).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: m.cancel }));
    expect(
      within(await openRemoveDialog()).queryByText(rateLimited),
    ).toBeNull();
  });
});
