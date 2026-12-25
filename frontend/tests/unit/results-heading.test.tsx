import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import ResultsLoading from "../../src/app/[locale]/(app)/runs/[runId]/results/loading";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { RUN_ID } from "../msw/handlers/runs";
import { server } from "../msw/server";

const me = vi.hoisted(() => ({ current: {} as object }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ runId: RUN_ID }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => me.current }));

const signedIn = { data: { memberships: [{ id: "ws-1" }] } };
const run = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;

beforeEach(() => {
  me.current = signedIn;
});

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("results title ($dir)", ({ dir, locale, messages }) => {
  function show(node = <ResultsPage />) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>{node}</QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  const title = () =>
    screen.getByRole("heading", { level: 1, name: messages.results.heading });
  const busy = () =>
    screen.getByRole("status", { name: messages.results.loading });

  it("is there while the account loads", () => {
    me.current = { isPending: true };
    show();
    expect(title()).toBeTruthy();
    expect(busy().getAttribute("aria-busy")).toBe("true");
  });

  it("is there while the run loads", () => {
    server.use(http.get(run, () => delay("infinite")));
    show();
    expect(title()).toBeTruthy();
    expect(busy().getAttribute("aria-busy")).toBe("true");
  });

  it("stays when the run cannot be read", async () => {
    server.use(http.get(run, () => new HttpResponse(null, { status: 404 })));
    show();
    const before = title();
    await screen.findByRole("alert");
    expect(title()).toBe(before);
  });

  it("is the same in the route's loading screen", () => {
    show(<ResultsLoading />);
    expect(title()).toBeTruthy();
    expect(busy()).toBeTruthy();
  });
});
