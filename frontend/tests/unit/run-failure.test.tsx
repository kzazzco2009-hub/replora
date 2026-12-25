import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { RunProgressPage } from "../../src/app/[locale]/(app)/runs/[runId]/run-progress-page";
import type { Run, RunIssue } from "../../src/lib/api/runs";
import { writeDigits } from "../../src/lib/format";
import { RUN_ID, run } from "../msw/handlers/runs";
import { server } from "../msw/server";

vi.mock("next/navigation", () => ({ useParams: () => ({ runId: RUN_ID }) }));
vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ data: { memberships: [{ id: "ws-1" }] } }),
}));

const path = `/api/v1/workspaces/ws-1/runs/${RUN_ID}`;

const issue = (
  code: string,
  params: RunIssue["params"] = {},
  node_id?: string,
): RunIssue => ({ code, path: "", params, node_id });

/** A run whose only step, `read`, failed with `error`. */
function failedRun(
  failure_issues: RunIssue[],
  error?: string,
  state: Run["state"] = "FAILED",
): Run {
  return {
    ...run,
    state,
    failure_issues,
    nodes: error
      ? [
          {
            node_id: "read",
            operation_id: "parse_csv",
            state: "FAILED",
            attempt: 1,
            error_code: error,
            warnings: [],
          },
        ]
      : [],
  };
}

afterEach(() => writeDigits("latn"));

describe.each([
  { locale: "en", messages: en },
  { locale: "ar", messages: ar },
] as const)("a failed run ($locale)", ({ locale, messages }) => {
  const { failure } = messages.runProgress;
  const copy = messages.errors;

  function show(
    body: Run,
    operationCopy: Record<string, string> = {},
    answer = () => HttpResponse.json(body),
  ) {
    server.use(http.get(path, answer));
    // Added copy stands in for a code that is not on this branch yet; real copy wins.
    const merged = {
      ...messages,
      errors: {
        ...copy,
        operation: { ...operationCopy, ...copy.operation },
      },
    };
    render(
      <NextIntlClientProvider
        locale={locale}
        messages={merged}
        onError={(error) => {
          throw error;
        }}
      >
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <RunProgressPage />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
  }

  const heading = () => screen.findByRole("heading", { name: failure.title });

  it("says the run took too long, with the limit and a next step", async () => {
    writeDigits("arab");
    show(failedRun([issue("RUN_TIMEOUT", { seconds: 900 })]));
    const section = (await heading()).closest("section")!;
    expect(section.textContent).toContain("٩٠٠");
    expect(section.textContent).toContain(failure.timeoutNext);
  });

  it("says the run kept crashing", async () => {
    show(failedRun([issue("RUN_CRASHED", { attempts: 3 })]));
    await heading();
    expect(screen.getByText(copy.run.RUN_CRASHED)).toBeTruthy();
    expect(screen.queryByText(failure.timeoutNext)).toBeNull();
  });

  it("gives a missing result once, and leaves the step's failure to the step", async () => {
    show(
      failedRun(
        [
          issue("NODE_FAILED", { error: "CSV_EMPTY" }, "read"),
          issue("OUTPUT_MISSING", { output: "report" }),
          issue("OUTPUT_MISSING", { output: "rows" }),
        ],
        "CSV_EMPTY",
      ),
    );
    await heading();
    expect(screen.getAllByText(copy.run.OUTPUT_MISSING)).toHaveLength(1);
    expect(screen.queryByText(copy.run.NODE_FAILED)).toBeNull();
    expect(screen.getByText(copy.operation.CSV_EMPTY)).toBeTruthy();
  });

  it("falls back to the step failure when it is the only reason", async () => {
    show(
      failedRun(
        [issue("NODE_FAILED", { error: "FILE_INTEGRITY" }, "read")],
        "FILE_INTEGRITY",
      ),
    );
    await heading();
    expect(screen.getByText(copy.run.NODE_FAILED)).toBeTruthy();
    expect(screen.getByText(copy.operation.FILE_INTEGRITY)).toBeTruthy();
  });

  it("shows the step's own message for NODE_TIMEOUT", async () => {
    show(
      failedRun(
        [issue("NODE_FAILED", { error: "NODE_TIMEOUT", seconds: 120 }, "read")],
        "NODE_TIMEOUT",
      ),
    );
    await heading();
    const message = createTranslator({ locale, messages })(
      "errors.operation.NODE_TIMEOUT",
      { seconds: 120, secondsText: "120" },
    );
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText(copy.generic)).toBeNull();
  });

  it("fills a step message with the failure's numbers and lists", async () => {
    show(
      failedRun(
        [
          issue(
            "NODE_FAILED",
            { error: "TOO_WIDE", limit: 1000, columns: ["a", "b"] },
            "read",
          ),
        ],
        "TOO_WIDE",
      ),
      { TOO_WIDE: "{limitText}: {columnsText}" },
    );
    const text = await screen.findByText(/1,000:/);
    expect(text.textContent).toContain("⁨a⁩");
    expect(text.textContent).toContain("⁨b⁩");
  });

  it("shows the generic text for a code it does not know", async () => {
    show(
      failedRun(
        [issue("NODE_FAILED", { error: "BRAND_NEW" }, "read")],
        "BRAND_NEW",
      ),
    );
    await heading();
    expect(screen.getByText(copy.generic)).toBeTruthy();
  });

  it("explains a failed step of a partial run, which sends only the code", async () => {
    show(failedRun([], "CSV_EMPTY", "PARTIAL"));
    expect(await screen.findByText(copy.operation.CSV_EMPTY)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: failure.title })).toBeNull();
  });

  it("stays generic when the message needs params a partial run lacks", async () => {
    show(failedRun([], "TOO_WIDE", "PARTIAL"), { TOO_WIDE: "{limitText}" });
    expect(await screen.findByText(copy.generic)).toBeTruthy();
  });

  it("loads the reason when the run fails while the page is open", async () => {
    let reads = 0;
    server.use(
      http.get(`${path}/events`, () =>
        HttpResponse.json({
          last_seq: 1,
          events: [
            {
              seq: 1,
              created_at: run.created_at,
              type: "state_changed",
              payload: { state: "FAILED" },
            },
          ],
        }),
      ),
    );
    const running = { ...failedRun([]), state: "RUNNING" as const };
    show(running, {}, () =>
      HttpResponse.json(reads++ ? failedRun([issue("RUN_CRASHED")]) : running),
    );
    await heading();
    expect(screen.getByText(copy.run.RUN_CRASHED)).toBeTruthy();
  });
});
