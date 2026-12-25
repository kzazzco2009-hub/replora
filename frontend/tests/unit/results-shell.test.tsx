import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { artifact } from "../msw/handlers/results";
import { RUN_ID, run } from "../msw/handlers/runs";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useParams: () => ({ runId: RUN_ID }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1" }] } }),
}));
const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;
const download = `${path}/outputs/${artifact.id}/download`;
const future = "2099-01-01T00:00:00Z";

beforeEach(() =>
  server.use(
    http.get(path, () =>
      HttpResponse.json({
        ...run,
        state: "PARTIAL",
        summary: {
          matched: 2,
          value_diff: 1,
          missing_left: 0,
          missing_right: 0,
        },
      }),
    ),
  ),
);
afterEach(() => vi.restoreAllMocks());

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("results shell ($dir)", ({ dir, locale, messages }) => {
  function show() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <ResultsPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  function links() {
    const followed = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      followed(this.getAttribute("href"), this.rel);
    });
    return followed;
  }

  it("shows the summary and requests an unmodified storage link on click", async () => {
    const url = "https://storage.example.com/file.csv?signature=Ab%2F1";
    const request = vi.fn(() => HttpResponse.json({ url, expires_at: future }));
    server.use(http.get(download, request));
    const followed = links();
    show();
    const button = await screen.findByRole("button", {
      name: new RegExp(artifact.name),
    });
    expect(
      screen
        .getByText(messages.results.statuses.matched, { selector: "dt > span" })
        .querySelector("svg"),
    ).toBeTruthy();
    // The count sits beside the pill, not in a box around it (P11 F-16).
    const chip = screen.getByText(messages.results.statuses.matched, {
      selector: "dt > span",
    });
    expect(chip.closest("dl > div")?.className).not.toContain("border");
    // Sizes read like every other screen: "2.0 KB", not "2,048 byte" (P11 C-07).
    expect(screen.getByText("2.0 KB")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(followed).toHaveBeenCalledExactlyOnceWith(url, "noopener"),
    );
  });

  it("leaves expired links unopened and requests a fresh link on retry", async () => {
    const url = "/api/files/report.csv?token=2";
    const request = vi
      .fn()
      .mockImplementationOnce(() =>
        HttpResponse.json({ url, expires_at: "2001-01-01T00:00:00Z" }),
      )
      .mockImplementation(() => HttpResponse.json({ url, expires_at: future }));
    server.use(http.get(download, request));
    const followed = links();
    show();
    const button = await screen.findByRole("button", {
      name: new RegExp(artifact.name),
    });
    fireEvent.click(button);
    expect(
      await screen.findByText(messages.results.downloadExpired),
    ).toBeTruthy();
    expect(followed).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(followed).toHaveBeenCalledExactlyOnceWith(url, "noopener"),
    );
    expect(request).toHaveBeenCalledTimes(2);
  });

  describe("outputs retention", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const daysAgo = (days: number) =>
      new Date(now - days * 86_400_000).toISOString();
    function runAged(days: number, finished = true) {
      server.use(
        http.get(path, () =>
          HttpResponse.json({
            ...run,
            state: finished ? "SUCCEEDED" : "RUNNING",
            created_at: daysAgo(days),
            finished_at: finished ? daysAgo(days) : null,
          }),
        ),
      );
    }
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(now);
      setScenario("outputs_list", "empty");
    });
    afterEach(() => vi.useRealTimers());

    it("keeps the normal empty state for a run 89 days old", async () => {
      runAged(89);
      show();
      expect(await screen.findByText(messages.results.noFiles)).toBeTruthy();
      expect(screen.queryByText(messages.results.expiredBody)).toBeNull();
    });

    it("shows the expired state, not an error, for a run 91 days old", async () => {
      runAged(91);
      show();
      expect(
        await screen.findByText(messages.results.expiredTitle),
      ).toBeTruthy();
      expect(screen.getByText(messages.results.expiredBody)).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps the normal state for a recent running run without finished_at", async () => {
      runAged(0, false);
      show();
      expect(await screen.findByText(messages.results.notReady)).toBeTruthy();
      expect(screen.queryByText(messages.results.expiredBody)).toBeNull();
    });

    it("counts from created_at when finished_at is missing", async () => {
      server.use(
        http.get(path, () =>
          HttpResponse.json({
            ...run,
            state: "SUCCEEDED",
            created_at: daysAgo(91),
            finished_at: null,
          }),
        ),
      );
      show();
      expect(
        await screen.findByText(messages.results.expiredBody),
      ).toBeTruthy();
    });
  });

  it("treats a 404 on download as expired and never shows the problem detail", async () => {
    server.use(
      http.get(download, () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "Not found",
            code: "NOT_FOUND",
            status: 404,
            detail: "internal detail",
          },
          { status: 404 },
        ),
      ),
    );
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(artifact.name) }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      messages.results.expiredBody,
    );
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it.each(["unknown", "501", "invalid"])(
    "keeps the download with preview case %s",
    async (scenario) => {
      setScenario("outputs_preview", scenario);
      show();
      const labels = messages.results;
      expect(
        await screen.findByText(
          scenario === "unknown" ? labels.statuses.unknown : labels.unavailable,
        ),
      ).toBeTruthy();
      expect(
        screen.getByRole("button", { name: new RegExp(artifact.name) }),
      ).toBeTruthy();
    },
  );

  it("shows a generic error for an unsafe download URL", async () => {
    server.use(
      http.get(download, () =>
        HttpResponse.json({
          url: "javascript:void(0)",
          expires_at: future,
        }),
      ),
    );
    const followed = links();
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(artifact.name) }),
    );
    expect(
      await screen.findByText(messages.results.requestFailed),
    ).toBeTruthy();
    expect(followed).not.toHaveBeenCalled();
  });
});
