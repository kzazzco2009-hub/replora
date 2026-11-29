import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import MembersPage from "../../src/app/[locale]/(app)/settings/members/page";
import { members } from "../msw/handlers/members";
import { resetScenarios, setScenario } from "../msw/scenarios";

vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    isPending: false,
    data: { memberships: [{ id: "ws-1", role: "owner" }] },
  }),
}));

afterEach(() => {
  resetScenarios();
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

    expect(await screen.findByText(members[0].display_name)).toBeTruthy();
    expect(screen.getByText(members[0].email)).toBeTruthy();
    expect(screen.getByText(m.roles.owner)).toBeTruthy();
    expect(screen.getByText(members[1].display_name)).toBeTruthy();
    expect(screen.getByText(m.roles.admin)).toBeTruthy();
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
});
