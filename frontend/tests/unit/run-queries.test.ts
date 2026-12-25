import { describe, expect, it } from "vitest";
import { runQueries } from "../../src/app/[locale]/(app)/runs/[runId]/run-queries";

const runId = "01937a5e-7f00-7000-8000-000000000601";

describe("runQueries", () => {
  it("reads the run", () => {
    expect(runQueries("ws", runId).map(([, path]) => path)).toEqual([
      `/workspaces/ws/runs/${runId}`,
    ]);
  });

  it("puts nothing from the URL but a UUID into a path", () => {
    for (const id of ["..", "%2e%2e", "../../auth/me", `${runId}/../x`])
      expect(runQueries("ws", id)).toEqual([]);
    expect(runQueries(undefined, runId)).toEqual([]);
  });
});
