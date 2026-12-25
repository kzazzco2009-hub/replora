import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunProgressPage } from "../../src/app/[locale]/(app)/runs/[runId]/run-progress-page";
import { createFormatters } from "../../src/lib/format";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({ useParams: () => ({ runId: RUN_ID }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({
    data: { memberships: [{ id: "ws-1" }], timezone: "Asia/Riyadh" },
  }),
}));

const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;

describe.each([
  { dir: "ltr", locale: "en", messages: en },
  { dir: "rtl", locale: "ar", messages: ar },
] as const)("run progress ($dir)", ({ dir, locale, messages }) => {
  function showProgress() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <div dir={dir}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryClientProvider client={client}>
            <RunProgressPage />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </div>,
    );
  }

  const { formatDateTime } = createFormatters({
    locale,
    timeZone: "Asia/Riyadh",
  });
  const times = () =>
    [...document.querySelectorAll("time")].map((time) => time.textContent);

  it("shows the created time in the profile timezone", async () => {
    server.use(http.get(path, () => HttpResponse.json(run)));
    showProgress();

    await screen.findByText(messages.runHistory.unfinished);
    expect(screen.getByText(messages.runHistory.created)).toBeTruthy();
    expect(times()).toEqual([formatDateTime(run.created_at)]);
  });

  it("shows the finished time once the events report the end", async () => {
    const finished = "2026-11-27T22:30:00Z";
    let reads = 0;
    server.use(
      http.get(path, () =>
        HttpResponse.json(
          reads++ === 0
            ? { ...run, state: "RUNNING" }
            : { ...run, state: "SUCCEEDED", finished_at: finished },
        ),
      ),
      http.get(`${path}/events`, () =>
        HttpResponse.json({
          last_seq: 1,
          events: [
            {
              seq: 1,
              created_at: finished,
              type: "state_changed",
              payload: { state: "SUCCEEDED" },
            },
          ],
        }),
      ),
    );
    showProgress();

    await vi.waitFor(() =>
      expect(times()).toEqual([
        formatDateTime(run.created_at),
        formatDateTime(finished),
      ]),
    );
    expect(reads).toBe(2);
  });

  it("announces run state and derives station states and warnings from events", async () => {
    const ids = ["read", "inspect", "compare", "export"];
    const [read] = ids;
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...run,
          state: "QUEUED",
          nodes: [],
          definition: {
            ...run.definition,
            nodes: ids.map((id) => ({ ...run.definition.nodes[0], id })),
          },
        }),
      ),
      http.get(`${path}/events`, () =>
        HttpResponse.json({
          last_seq: 3,
          events: [
            {
              seq: 1,
              created_at: run.created_at,
              type: "state_changed",
              payload: { state: "RUNNING" },
            },
            {
              seq: 2,
              created_at: run.created_at,
              type: "node_finished",
              node_id: read,
              payload: { warnings: [] },
            },
            {
              seq: 3,
              created_at: run.created_at,
              type: "warning",
              payload: {
                issue: {
                  code: "MISSING",
                  path: "",
                  params: {},
                  node_id: "export",
                },
              },
            },
          ],
        }),
      ),
    );
    showProgress();
    await screen.findByText(messages.runProgress.states.RUNNING, undefined, {
      timeout: 3_000,
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").querySelector("svg")).toBeTruthy();
    const rail = within(
      screen.getByRole("list", { name: messages.runReview.pipeline }),
    );
    const stations = rail.getAllByRole("listitem");
    const labels = messages.runProgress.station;
    [labels.done, labels.active, labels.waiting, labels.warning].forEach(
      (label, index) => {
        expect(within(stations[index]).getByText(label)).toBeTruthy();
        // The plan's node id is internal; nothing here names a file, so nothing shows (P11 C-05).
        expect(stations[index].textContent).not.toContain(ids[index]);
      },
    );
    expect(screen.getByText(messages.errors.validation.MISSING)).toBeTruthy();
  });

  it("names each station after its operation, and numbers one it does not know", async () => {
    // The seeded reconciliation as the real API returns it, plus an operation newer than the app.
    const nodes = [
      ["left", "parse_csv"],
      ["right", "parse_csv"],
      ["compare", "compare"],
      ["report", "report_csv"],
      ["extra", "from_a_newer_server"],
    ].map(([id, op]) => ({
      id,
      operation: { id: op, version: 1 },
      params: {},
    }));
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...run,
          definition: { ...run.definition, nodes },
          nodes: [],
        }),
      ),
    );
    showProgress();
    const stations = within(
      await screen.findByRole("list", { name: messages.runReview.pipeline }),
    ).getAllByRole("listitem");
    const { operations } = messages;
    expect(
      stations.map((station) => station.querySelector("h3")?.textContent),
    ).toEqual([
      operations.parse_csv.title,
      operations.parse_csv.title,
      operations.compare.title,
      operations.report_csv.title,
      messages.runProgress.unknownStep.replace("{number}", "5"),
    ]);
    // No internal id of the plan ("left", "right", "compare") reaches the screen (P11 C-05).
    for (const station of stations)
      expect(station.textContent).not.toMatch(/left|right|extra|report\b/);
  });

  it("names the file a read step takes, as the review does", async () => {
    const nodes = ["left", "right"].map((id) => ({
      id,
      operation: { id: "parse_csv", version: 1 },
      params: {},
    }));
    const inputs = [
      ["left", "orders.csv"],
      ["right", "payments.csv"],
    ].map(([nodeId, label]) => ({
      name: nodeId,
      label,
      artifact_type: "RawFile" as const,
      columns: [],
      targets: [{ node_id: nodeId, port: "file" }],
    }));
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...run,
          definition: { ...run.definition, nodes, inputs },
          nodes: [],
        }),
      ),
    );
    showProgress();
    const stations = within(
      await screen.findByRole("list", { name: messages.runReview.pipeline }),
    ).getAllByRole("listitem");
    expect(stations[0].textContent).toContain("orders.csv");
    expect(stations[1].textContent).toContain("payments.csv");
    expect(stations[0].textContent).not.toContain("left");
  });

  it("shows a pending state and a mapped failure without the problem detail", async () => {
    server.use(
      http.get(path, () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "private",
            code: "RATE_LIMITED",
            status: 429,
            detail: "internal detail",
          },
          { status: 429 },
        ),
      ),
    );
    showProgress();
    expect(screen.getByLabelText(messages.runProgress.loading)).toBeTruthy();
    expect(
      await screen.findByText(messages.errors.problem.RATE_LIMITED),
    ).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();
  });

  it("shows the empty state for a run without stations", async () => {
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...run,
          definition: { ...run.definition, nodes: [] },
          nodes: [],
        }),
      ),
    );
    showProgress();
    expect(await screen.findByText(messages.runReview.emptyPlan)).toBeTruthy();
  });

  it("shows failed and skipped nodes with icon and text, mapped from error_code, without a finish time", async () => {
    const ids = ["read", "inspect", "export"];
    const node = (node_id: string, state: string, error_code?: string) => ({
      node_id,
      operation_id: "parse_csv",
      state,
      attempt: 1,
      warnings: [],
      ...(error_code && { error_code }),
    });
    server.use(
      http.get(path, () =>
        HttpResponse.json({
          ...run,
          state: "FAILED",
          definition: {
            ...run.definition,
            nodes: ids.map((id) => ({ ...run.definition.nodes[0], id })),
          },
          nodes: [
            node("read", "FAILED", "FILE_TOO_LARGE"),
            node("inspect", "FAILED", "SOME_UNKNOWN_CODE"),
            node("export", "SKIPPED"),
          ],
        }),
      ),
    );
    showProgress();
    const labels = messages.runProgress.station;
    const stations = within(
      await screen.findByRole("list", { name: messages.runReview.pipeline }),
    ).getAllByRole("listitem");
    expect(within(stations[0]).getByText(labels.failed)).toBeTruthy();
    expect(
      within(stations[0]).getByText(messages.errors.problem.FILE_TOO_LARGE),
    ).toBeTruthy();
    expect(within(stations[1]).getByText(messages.errors.generic)).toBeTruthy();
    expect(within(stations[2]).getByText(labels.skipped)).toBeTruthy();
    stations.forEach((station) =>
      expect(station.querySelector("svg")).toBeTruthy(),
    );
    expect(screen.queryByText(/Invalid Date|NaN/)).toBeNull();
  });
});
