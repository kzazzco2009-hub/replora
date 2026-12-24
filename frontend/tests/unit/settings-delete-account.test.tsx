import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import DeleteAccountPage from "../../src/app/[locale]/(app)/settings/delete-account/page";
import { onSessionExpired, refreshSession } from "../../src/lib/api/session";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const { replace, locale } = vi.hoisted(() => ({
  replace: vi.fn(),
  locale: { current: "en" },
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ locale: locale.current }),
  useRouter: () => ({ replace }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", code: "en", messages: en },
  { dir: "rtl", code: "ar", messages: ar },
] as const)("delete account ($dir)", ({ dir, code, messages }) => {
  const t = messages.account;
  beforeEach(() => {
    locale.current = code;
  });

  function show() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={code} messages={messages}>
          <QueryClientProvider client={client}>
            <DeleteAccountPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    return client;
  }

  async function openDialog() {
    fireEvent.click(screen.getByRole("button", { name: t.open }));
    return screen.findByRole("dialog");
  }

  function confirm(dialog: HTMLElement, password = "pw-123456") {
    fireEvent.change(
      within(dialog).getByLabelText(messages.auth.signIn.passwordLabel),
      {
        target: { value: password },
      },
    );
    fireEvent.click(within(dialog).getByRole("button", { name: t.confirm }));
  }

  it("keeps the danger zone labelled and explains the consequences in the dialog", async () => {
    show();
    expect(screen.getByRole("heading", { name: t.dangerZone })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    const dialog = await openDialog();
    for (const text of Object.values(t.consequences)) {
      expect(within(dialog).getByText(text)).toBeTruthy();
    }
    expect(within(dialog).getByText(t.dialogTitle)).toBeTruthy();
  });

  it("sends the password with CSRF, clears the cache and goes to sign-in", async () => {
    const del = vi.fn();
    server.use(
      http.delete("/api/v1/auth/me", async ({ request }) => {
        del(request.headers.get("X-CSRF-Token"), await request.clone().json());
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const client = show();
    client.setQueryData(["me"], { id: "u1" });
    confirm(await openDialog());
    await vi.waitFor(() =>
      expect(replace).toHaveBeenCalledWith(`/${code}/sign-in?accountDeleted=1`),
    );
    expect(del).toHaveBeenCalledWith("test-token", { password: "pw-123456" });
    expect(client.getQueryData(["me"])).toBeUndefined();
  });

  it("does not report an expired session after the deletion", async () => {
    server.use(
      http.post("/api/v1/auth/refresh", () =>
        HttpResponse.json({}, { status: 401 }),
      ),
    );
    const expired = vi.fn();
    onSessionExpired(expired);
    show();
    confirm(await openDialog());
    await vi.waitFor(() => expect(replace).toHaveBeenCalled());

    expect(await refreshSession()).toBe(false);
    expect(expired).not.toHaveBeenCalled();
  });

  it("stays open and signed in on a wrong password", async () => {
    setScenario("auth_delete_me", "password_incorrect");
    show();
    confirm(await openDialog());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      messages.errors.problem.PASSWORD_INCORRECT,
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("explains OWNS_SHARED_WORKSPACE as any non-personal workspace without pointing to a delete", async () => {
    server.use(
      http.delete("/api/v1/auth/me", () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Conflict",
            status: 409,
            code: "OWNS_SHARED_WORKSPACE",
            detail: "workspace 42 has 3 members",
          },
          { status: 409 },
        ),
      ),
    );
    show();
    confirm(await openDialog());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      messages.errors.problem.OWNS_SHARED_WORKSPACE,
    );
    expect(alert.textContent).not.toContain("workspace 42");
    const text = messages.errors.problem.OWNS_SHARED_WORKSPACE;
    expect(text).toMatch(/other than your personal|غير مساحتك الشخصية/);
    expect(text).not.toMatch(/delete that|settings|احذف|إعداداتها/i);
    expect(text).not.toMatch(/shared with|مشتركة/);
    expect(replace).not.toHaveBeenCalled();
  });

  it("clears the password when the dialog is cancelled", async () => {
    show();
    const dialog = await openDialog();
    const field = within(dialog).getByLabelText<HTMLInputElement>(
      messages.auth.signIn.passwordLabel,
    );
    fireEvent.change(field, { target: { value: "secret" } });
    fireEvent.click(within(dialog).getByRole("button", { name: t.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      (await openDialog()).querySelector<HTMLInputElement>("input")?.value,
    ).toBe("");
  });
});
