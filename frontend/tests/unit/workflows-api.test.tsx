import {
  QueryClient,
  QueryClientProvider,
  type UseQueryResult,
} from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api/problem";
import {
  useWorkflow,
  useWorkflowVersion,
  workflowError,
} from "../../src/lib/api/workflows";
import { WORKFLOW_ID, workflowDetail } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";

const ws = "ws-1";

function setup<T>(hook: () => T) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(hook, { wrapper });
}

describe("reads", () => {
  it("loads a workflow with its versions, then a version's definition", async () => {
    const detail = setup(() => useWorkflow(ws, WORKFLOW_ID));
    expect(detail.result.current.isPending).toBe(true);
    await waitFor(() => expect(detail.result.current.isSuccess).toBe(true));
    expect(detail.result.current.data).toEqual(workflowDetail);

    const version = setup(() => useWorkflowVersion(ws, WORKFLOW_ID, 3));
    await waitFor(() => expect(version.result.current.isSuccess).toBe(true));
    expect(version.result.current.data?.definition.workflow_version).toBe(3);
    expect(version.result.current.data?.definition.inputs).toHaveLength(2);
  });

  it("keeps the versions of one workflow under its own query key", async () => {
    const one = setup(() => useWorkflowVersion(ws, WORKFLOW_ID, 1));
    const two = setup(() => useWorkflowVersion(ws, WORKFLOW_ID, 2));
    await waitFor(() => expect(two.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(one.result.current.isSuccess).toBe(true));
    expect(one.result.current.data?.version).toBe(1);
    expect(two.result.current.data?.version).toBe(2);
  });

  it.each<[string, () => UseQueryResult, string | undefined]>([
    [
      "an unknown version",
      () => useWorkflowVersion(ws, WORKFLOW_ID, 9),
      undefined,
    ],
    ["an unknown workflow", () => useWorkflow(ws, "missing"), undefined],
    ["a rate limit", () => useWorkflow(ws, WORKFLOW_ID), "RATE_LIMITED"],
  ])(
    "maps %s to a message key without the problem detail",
    async (_, hook, scenario) => {
      if (scenario) setScenario("workflows_get", scenario);
      const { result } = setup(hook);
      await waitFor(() => expect(result.current.isError).toBe(true));
      const error = workflowError(result.current.error);
      expect(error.messageKey).toBe(
        `errors.problem.${scenario ?? "NOT_FOUND"}`,
      );
      expect(JSON.stringify(error)).not.toContain("internal detail");
    },
  );
});

describe("workflowError", () => {
  it("maps a non-API failure to the generic message", () => {
    expect(workflowError(new TypeError("network")).messageKey).toBe(
      "errors.generic",
    );
  });

  it("maps 422 field errors by name and other statuses to none", () => {
    const problem = {
      type: "about:blank",
      title: "t",
      code: "VALIDATION_FAILED",
    };
    const invalid = new ApiError({
      ...problem,
      status: 422,
      errors: [
        { path: "body.file_ids", code: "INVALID", params: { expected: 2 } },
      ],
    });
    expect(workflowError(invalid).fields.file_ids).toEqual({
      messageKey: "errors.validation.INVALID",
      params: { expected: 2 },
    });
    const stale = new ApiError({
      ...problem,
      status: 409,
      code: "BASE_VERSION_STALE",
    });
    expect(workflowError(stale)).toEqual({
      messageKey: "errors.problem.BASE_VERSION_STALE",
      fields: {},
      form: [],
    });
  });
});
