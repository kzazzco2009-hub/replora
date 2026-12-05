import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import started from "../../../contracts/fixtures/auth/auth_start_export.json";
import exported from "../../../contracts/fixtures/auth/auth_get_export.json";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import YourDataPage from "../../src/app/[locale]/(app)/settings/data/page";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("your data ($dir)", ({ dir, locale, messages }) => {
  const t = messages.dataExport;

  function show() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <YourDataPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  const startButton = () => screen.getByRole("button", { name: t.start });

  it("explains the contents and retention before any request", () => {
    show();
    for (const text of [
      t.includes.profile,
      t.includes.memberships,
      t.includes.personal,
      t.excluded,
      t.retention,
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("starts with CSRF, shows progress, then offers the download", async () => {
    const post = vi.fn();
    server.use(
      http.post("/api/v1/auth/me/export", ({ request }) => {
        post(request.headers.get("X-CSRF-Token"));
        return HttpResponse.json(started.ok.body, { status: 202 });
      }),
    );
    setScenario("auth_get_export", "pending");
    show();
    fireEvent.click(startButton());
    expect((await screen.findByRole("status")).textContent).toBe(t.preparing);
    expect(post).toHaveBeenCalledWith("test-token");
    expect(startButton().hasAttribute("disabled")).toBe(true);

    setScenario("auth_get_export", "ok");
    const link = await screen.findByRole(
      "link",
      { name: t.download },
      { timeout: 5000 },
    );
    expect(link.getAttribute("href")).toBe(exported.ok.body.url);
    expect(screen.getByRole("status").textContent).toBe(t.ready);
  }, 10000);

  it("says so when the export failed, and allows trying again", async () => {
    setScenario("auth_get_export", "failed");
    show();
    fireEvent.click(startButton());
    expect((await screen.findByRole("alert")).textContent).toContain(t.failed);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: t.again })).toBeTruthy();
  });

  it("refuses an unsafe download link", async () => {
    server.use(
      http.get("/api/v1/auth/me/export/:id", () =>
        HttpResponse.json({ status: "ready", url: "javascript:alert(1)" }),
      ),
    );
    show();
    fireEvent.click(startButton());
    expect((await screen.findByRole("alert")).textContent).toContain(
      messages.errors.generic,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("maps RATE_LIMITED to its message and never shows the detail", async () => {
    server.use(
      http.post("/api/v1/auth/me/export", () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Too Many Requests",
            status: 429,
            code: "RATE_LIMITED",
            detail: "internal limiter bucket 7",
          },
          { status: 429 },
        ),
      ),
    );
    show();
    fireEvent.click(startButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(messages.errors.problem.RATE_LIMITED);
    expect(alert.textContent).not.toContain("limiter");
  });
});
