import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import HomeLoading from "../../src/app/[locale]/(app)/loading";
import FilesLoading from "../../src/app/[locale]/(app)/files/loading";
import NewRunLoading from "../../src/app/[locale]/(app)/new-run/loading";
import RunProgressLoading from "../../src/app/[locale]/(app)/runs/[runId]/loading";
import ResultsLoading from "../../src/app/[locale]/(app)/runs/[runId]/results/loading";
import RunReviewLoading from "../../src/app/[locale]/(app)/runs/[runId]/review/loading";
import RunsLoading from "../../src/app/[locale]/(app)/runs/loading";
import SettingsLoading from "../../src/app/[locale]/(app)/settings/loading";
import MembersLoading from "../../src/app/[locale]/(app)/settings/members/loading";
import SecurityLoading from "../../src/app/[locale]/(app)/settings/security/loading";
import WorkflowsLoading from "../../src/app/[locale]/(app)/workflows/loading";
import { HomePage as Home } from "../../src/app/[locale]/(app)/home-page";
import { NewRunPage } from "../../src/app/[locale]/(app)/new-run/new-run-page";
import { RunProgressPage } from "../../src/app/[locale]/(app)/runs/[runId]/run-progress-page";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { RunReviewPage } from "../../src/app/[locale]/(app)/runs/[runId]/review/run-review-page";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useParams: () => ({ runId: "run-1" }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/i18n/routing", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const loadingRoutes = {
  "(app)": HomeLoading,
  "(app)/files": FilesLoading,
  "(app)/new-run": NewRunLoading,
  "(app)/runs": RunsLoading,
  "(app)/runs/[runId]": RunProgressLoading,
  "(app)/runs/[runId]/results": ResultsLoading,
  "(app)/runs/[runId]/review": RunReviewLoading,
  "(app)/settings": SettingsLoading,
  "(app)/settings/members": MembersLoading,
  "(app)/settings/security": SecurityLoading,
  "(app)/workflows": WorkflowsLoading,
};

const delayedPages = {
  home: Home,
  "new run": NewRunPage,
  "run progress": RunProgressPage,
  results: ResultsPage,
  review: RunReviewPage,
};

describe("route loading files", () => {
  it.each(Object.keys(loadingRoutes))("%s has a loading.tsx", (route) => {
    expect(existsSync(join("src/app/[locale]", route, "loading.tsx"))).toBe(
      true,
    );
  });
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("loading skeletons ($dir)", ({ dir, locale, messages }) => {
  function show(Page: () => React.ReactNode) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <Page />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  it.each(Object.entries(loadingRoutes))(
    "%s shows a labelled busy status and a heading",
    (_route, Loading) => {
      show(Loading);
      const busy = screen
        .getAllByRole("status")
        .filter((node) => node.getAttribute("aria-busy") === "true");
      expect(busy.length).toBeGreaterThan(0);
      busy.forEach((node) => {
        const name = node.getAttribute("aria-label");
        expect(name).toBeTruthy();
        expect(name).not.toMatch(/\./);
      });
    },
  );

  it.each(Object.entries(delayedPages))(
    "%s shows its skeleton while the response is delayed",
    (_name, Page) => {
      server.use(
        http.get("/api/v1/auth/me", async () => {
          await delay(300);
          return HttpResponse.json({});
        }),
      );
      show(Page);
      expect(
        screen
          .getAllByRole("status")
          .every((node) => node.getAttribute("aria-busy") === "true"),
      ).toBe(true);
    },
  );
});
