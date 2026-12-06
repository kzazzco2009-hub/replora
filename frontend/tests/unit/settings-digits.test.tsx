import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { http } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import SettingsPage from "../../src/app/[locale]/(app)/settings/page";
import { useFormatters } from "../../src/lib/use-formatters";
import { server } from "../msw/server";

vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }));

function Probe() {
  return <p data-testid="probe">{useFormatters().formatNumber(2026)}</p>;
}

beforeEach(() => localStorage.clear());

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("digits setting ($dir)", ({ dir, locale, messages }) => {
  const t = messages.settings;

  it("defaults to Western, applies at once, persists, and sends nothing", async () => {
    const patch = vi.fn();
    server.use(http.patch("/api/v1/auth/me", () => patch()));
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <SettingsPage />
            <Probe />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
    const western = await screen.findByLabelText<HTMLInputElement>(
      t.digits_latn,
    );
    const arabic = screen.getByLabelText<HTMLInputElement>(t.digits_arab);
    expect(western.checked).toBe(true);
    expect(screen.getByText(t.digitsHelp)).toBeTruthy();
    expect(screen.getByTestId("probe").textContent).toMatch(/2.?026/);

    fireEvent.click(arabic);
    expect(arabic.checked).toBe(true);
    expect(screen.getByTestId("probe").textContent).toMatch(/^[٠-٩٬,]+$/);
    expect(localStorage.getItem("replora.digits")).toBe("arab");

    fireEvent.click(western);
    expect(localStorage.getItem("replora.digits")).toBe("latn");
    expect(patch).not.toHaveBeenCalled();
  });
});
