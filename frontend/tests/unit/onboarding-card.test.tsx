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
import { OnboardingCard } from "../../src/components/features/home/onboarding-card";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { sampleFiles } from "../msw/handlers/files";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  push.mockClear();
  localStorage.clear();
  document.cookie = "replora_csrf=test-token";
});

afterEach(() => {
  localStorage.clear();
});

function renderCard(dir: "ltr" | "rtl", messages: typeof en, show = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <div dir={dir}>
      <NextIntlClientProvider
        locale={dir === "rtl" ? "ar" : "en"}
        messages={messages}
      >
        <QueryClientProvider client={client}>
          <OnboardingCard wsId="ws-1" show={show} />
        </QueryClientProvider>
      </NextIntlClientProvider>
    </div>,
  );
}

describe.each([
  { dir: "ltr", messages: en },
  { dir: "rtl", messages: ar },
] as const)("OnboardingCard (dir=$dir)", ({ dir, messages }) => {
  const { onboarding, errors } = messages;

  it("renders nothing when there are already runs", () => {
    renderCard(dir, messages, false);
    expect(screen.queryByText(onboarding.heading)).toBeNull();
    expect(screen.queryByText(onboarding.takeTheTour)).toBeNull();
  });

  it("shows the card when there are no runs yet", () => {
    renderCard(dir, messages);
    expect(screen.getByText(onboarding.heading)).toBeTruthy();
    expect(screen.getByRole("button", { name: onboarding.tryIt })).toBeTruthy();
  });

  it("dismiss hides the card and persists across remounts; show-again brings it back", () => {
    const { unmount } = renderCard(dir, messages);
    fireEvent.click(screen.getByRole("button", { name: onboarding.dismiss }));
    expect(screen.queryByText(onboarding.heading)).toBeNull();
    expect(
      screen.getByRole("button", { name: onboarding.takeTheTour }),
    ).toBeTruthy();
    unmount();

    renderCard(dir, messages);
    expect(screen.queryByText(onboarding.heading)).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: onboarding.takeTheTour }),
    );
    expect(screen.getByText(onboarding.heading)).toBeTruthy();
  });

  it("dismiss still works in-session when storage throws", () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("blocked");
    };
    renderCard(dir, messages);

    fireEvent.click(screen.getByRole("button", { name: onboarding.dismiss }));

    expect(screen.queryByText(onboarding.heading)).toBeNull();
    expect(
      screen.getByRole("button", { name: onboarding.takeTheTour }),
    ).toBeTruthy();
    Storage.prototype.setItem = original;
  });

  it("creates the sample files and navigates to the describe step with their ids", async () => {
    setScenario("files_create_samples", "ok");
    renderCard(dir, messages);

    fireEvent.click(screen.getByRole("button", { name: onboarding.tryIt }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledExactlyOnceWith(
        `/new-run?sampleFileIds=${encodeURIComponent(
          sampleFiles.map((file) => file.id).join(","),
        )}`,
      ),
    );
  });

  it("says so when the request never reaches the server", async () => {
    server.use(http.post("/api/v1/*", () => HttpResponse.error()));
    renderCard(dir, messages);
    fireEvent.click(screen.getByRole("button", { name: onboarding.tryIt }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(errors.network),
    );
  });

  it("shows a localized error with no raw detail, and retries", async () => {
    setScenario("files_create_samples", "RATE_LIMITED");
    renderCard(dir, messages);

    fireEvent.click(screen.getByRole("button", { name: onboarding.tryIt }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(errors.problem.RATE_LIMITED)).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
    expect(push).not.toHaveBeenCalled();

    setScenario("files_create_samples", "ok");
    fireEvent.click(screen.getByRole("button", { name: onboarding.tryIt }));

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });
});
