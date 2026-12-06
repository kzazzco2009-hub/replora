import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import SettingsPage from "../../src/app/[locale]/(app)/settings/page";
import { OnboardingCard } from "../../src/components/features/home/onboarding-card";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/i18n/routing", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }));

const key = "replora:onboarding-dismissed";
beforeEach(() => {
  push.mockClear();
  localStorage.clear();
  document.cookie = "replora_csrf=test-token";
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)(
  "getting started in settings ($dir)",
  ({ dir, locale, messages }) => {
    const labels = messages.settings;

    function show(page: React.ReactNode) {
      return render(
        <div dir={dir}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <QueryClientProvider client={new QueryClient()}>
              {page}
            </QueryClientProvider>
          </NextIntlClientProvider>
        </div>,
      );
    }
    const reopen = () =>
      screen.findByRole("button", { name: labels.showGettingStarted });

    it("has a keyboard-reachable button with an accessible name", async () => {
      show(<SettingsPage />);
      const button = await reopen();
      expect(button.tagName).toBe("BUTTON");
      expect(button.tabIndex).toBeGreaterThanOrEqual(0);
      button.focus();
      expect(document.activeElement).toBe(button);
      expect(
        screen.getByRole("region", { name: labels.gettingStarted }),
      ).toBeTruthy();
    });

    it("clears the dismissal, opens Home, and the card shows again even with runs", async () => {
      localStorage.setItem(key, "1");
      show(<SettingsPage />);
      fireEvent.click(await reopen());
      expect(localStorage.getItem(key)).not.toBe("1");
      expect(push).toHaveBeenCalledExactlyOnceWith("/");

      show(<OnboardingCard wsId="ws-1" show={false} />);
      expect(
        screen.getByRole("heading", { name: messages.onboarding.heading }),
      ).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: messages.onboarding.takeTheTour }),
      ).toBeNull();
    });

    it("goes back to hidden for a user with runs once the card is dismissed", async () => {
      localStorage.setItem(key, "pinned");
      show(<OnboardingCard wsId="ws-1" show={false} />);
      fireEvent.click(
        await screen.findByRole("button", {
          name: messages.onboarding.dismiss,
        }),
      );
      expect(localStorage.getItem(key)).toBe("1");
      expect(screen.queryByText(messages.onboarding.heading)).toBeNull();
    });

    it("does not crash and still opens Home when storage throws", async () => {
      show(<SettingsPage />);
      const button = await reopen();
      for (const method of ["getItem", "setItem", "removeItem"] as const)
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new DOMException("blocked", "SecurityError");
        });
      fireEvent.click(button);
      expect(push).toHaveBeenCalledExactlyOnceWith("/");
      show(<OnboardingCard wsId="ws-1" show />);
      expect(
        screen.getByRole("heading", { name: messages.onboarding.heading }),
      ).toBeTruthy();
    });
  },
);
