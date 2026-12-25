import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { ResultsPage } from "../../src/app/[locale]/(app)/runs/[runId]/results/results-page";
import { artifact } from "../msw/handlers/results";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({
  useParams: () => ({ runId: RUN_ID }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1" }] } }),
}));
const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;
const now = new Date().toISOString();

beforeEach(() =>
  server.use(
    http.get(path, () =>
      HttpResponse.json({
        ...run,
        state: "SUCCEEDED",
        created_at: now,
        finished_at: now,
      }),
    ),
  ),
);

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("results preview ($dir)", ({ dir, locale, messages }) => {
  function show(output: object, preview?: () => Response) {
    server.use(http.get(`${path}/outputs`, () => HttpResponse.json([output])));
    if (preview) server.use(http.get(`${path}/outputs/:id/preview`, preview));
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={new QueryClient()}>
            <ResultsPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }
  const download = () =>
    screen.findByRole("button", { name: new RegExp(artifact.name) });

  it("shows the preview rows when row_count is null (the real API shape)", async () => {
    show({ ...artifact, row_count: null });
    const table = await screen.findByRole("table", {
      name: messages.results.preview,
    });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      messages.results.count.replace("{count}", "3"),
    );
    expect(await download()).toBeTruthy();
  });

  it("keeps the preview and says so when the output has no rows", async () => {
    show({ ...artifact, row_count: null }, () =>
      HttpResponse.json({ columns: [], rows: [], total: 0, offset: 0 }),
    );
    expect(await screen.findByText(messages.results.noRows)).toBeTruthy();
    expect(await download()).toBeTruthy();
  });

  // The real API calls every column text. `<bdi>` gives the value its own direction
  // (left to right with no letters in it), so Arabic does not show -5.00 as 5.00-.
  it("isolates a negative value from the page's direction", async () => {
    show({ ...artifact, row_count: null }, () =>
      HttpResponse.json({
        columns: [{ name: "difference", type: "string", nullable: true }],
        rows: [{ row: 0, status: "value_diff", cells: ["-5.00"] }],
        total: 1,
        offset: 0,
      }),
    );
    const value = await screen.findByText("-5.00");
    expect(value.tagName).toBe("BDI");
    expect(value.getAttribute("dir")).toBeNull();
  });

  it("offers only the download for a non-CSV output, with no preview request or error", async () => {
    const preview = vi.fn(() => HttpResponse.json({}));
    show({ ...artifact, name: "report.xlsx", format: "xlsx" }, preview);
    expect(
      await screen.findByRole("button", { name: /report\.xlsx/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(preview).not.toHaveBeenCalled();
  });
});
