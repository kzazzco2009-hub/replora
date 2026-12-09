import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  useCreateWorkflow,
  useCreateWorkflowVersion,
  useDeleteWorkflow,
  useReplayCheck,
  useStartWorkflowRun,
  workflowError,
  workflowKey,
  workflowsKey,
} from "../../src/lib/api/workflows";
import { drift, WORKFLOW_ID } from "../msw/handlers/workflows";
import { setScenario } from "../msw/scenarios";
import { server } from "../msw/server";

const ws = "ws-1";
const runInput = {
  workflowId: WORKFLOW_ID,
  version: 3,
  fileIds: ["f1", "f2"],
  idempotencyKey: "k",
};
const listKey = [...workflowsKey(ws), undefined];

function setup<T>(hook: () => T) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(hook, { wrapper }) };
}

/** Marks a cached query as loaded, so a later `isInvalidated` proves it was invalidated. */
const seed = (client: QueryClient, key: readonly unknown[]) =>
  client.setQueryData(key, { seeded: true });
const invalidated = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated;

/** Runs a mutation that must fail, and returns the error it threw. */
async function failure(run: () => Promise<unknown>) {
  let error: unknown;
  await act(async () => {
    error = await run().then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
  });
  return error;
}

const received: Request[] = [];
server.events.on("request:start", ({ request }) =>
  received.push(request.clone()),
);
/** The Idempotency-Key and JSON body of the last request the server saw. */
async function lastRequest() {
  const request = received.at(-1) as Request;
  const key = request.headers.get("Idempotency-Key");
  return { key, body: await request.json() };
}

beforeEach(() => {
  document.cookie = "replora_csrf=test-token";
  received.length = 0;
});

describe("save, delete and map", () => {
  it("saves a draft as a workflow and invalidates the list", async () => {
    const { result, client } = setup(() => useCreateWorkflow(ws));
    seed(client, listKey);
    await act(() =>
      result.current.mutateAsync({
        name: "Saved",
        draftId: "d1",
        idempotencyKey: "k1",
      }),
    );
    expect((await lastRequest()).body).toEqual({
      name: "Saved",
      draft_id: "d1",
    });
    expect(invalidated(client, listKey)).toBe(true);
  });

  it.each(["DRAFT_INVALID", "PERMISSION_DENIED", "RATE_LIMITED"])(
    "maps a failed save (%s) without the problem detail",
    async (code) => {
      setScenario("workflows_create", code);
      const { result, client } = setup(() => useCreateWorkflow(ws));
      seed(client, listKey);
      const error = await failure(() =>
        result.current.mutateAsync({
          name: "x",
          draftId: "d1",
          idempotencyKey: "k2",
        }),
      );
      expect(workflowError(error).messageKey).toBe(`errors.problem.${code}`);
      expect(JSON.stringify(workflowError(error))).not.toContain(
        "internal detail",
      );
      expect(invalidated(client, listKey)).toBe(false);
    },
  );

  it("answers a retried key with the same workflow, and refuses it for another name", async () => {
    const { result } = setup(() => useCreateWorkflow(ws));
    const save = { name: "Saved", draftId: "d1", idempotencyKey: "k3" };
    const first = await act(() => result.current.mutateAsync(save));
    expect(await act(() => result.current.mutateAsync(save))).toEqual(first);
    const error = await failure(() =>
      result.current.mutateAsync({ ...save, name: "Other" }),
    );
    expect(workflowError(error).messageKey).toBe(
      "errors.problem.IDEMPOTENCY_KEY_MISMATCH",
    );
  });

  it("deletes: drops the detail query and invalidates the list", async () => {
    const { result, client } = setup(() => useDeleteWorkflow(ws));
    seed(client, listKey);
    seed(client, workflowKey(ws, WORKFLOW_ID));
    await act(() => result.current.mutateAsync(WORKFLOW_ID));
    expect(client.getQueryState(workflowKey(ws, WORKFLOW_ID))).toBeUndefined();
    expect(invalidated(client, listKey)).toBe(true);
  });

  it("maps a mapping into version n+1 and invalidates the workflow", async () => {
    const { result, client } = setup(() =>
      useCreateWorkflowVersion(ws, WORKFLOW_ID),
    );
    seed(client, workflowKey(ws, WORKFLOW_ID));
    const mapping = { orders: { amount: "Amount " } };
    await act(() => result.current.mutateAsync({ baseVersion: 3, mapping }));
    expect((await lastRequest()).body).toEqual({ base_version: 3, mapping });
    expect(invalidated(client, workflowKey(ws, WORKFLOW_ID))).toBe(true);
  });

  it("reports a stale base and a bad mapping per field", async () => {
    const { result } = setup(() => useCreateWorkflowVersion(ws, WORKFLOW_ID));
    const input = { baseVersion: 2, mapping: { orders: { amount: "x" } } };
    setScenario("workflows_create_version", "BASE_VERSION_STALE");
    expect(
      workflowError(await failure(() => result.current.mutateAsync(input)))
        .messageKey,
    ).toBe("errors.problem.BASE_VERSION_STALE");
    setScenario("workflows_create_version", "BAD_MAPPING");
    const bad = await failure(() => result.current.mutateAsync(input));
    expect(workflowError(bad).fields).toMatchObject({
      "mapping.orders.amount": { messageKey: "errors.validation.INVALID" },
    });
  });
});

it("checks files: compatible, drift with suggestions, wrong count", async () => {
  const { result } = setup(() => useReplayCheck(ws, WORKFLOW_ID));
  await act(() => result.current.mutateAsync(["f1", "f2"]));
  expect(result.current.data).toEqual({ compatible: true, drift: [] });
  setScenario("workflows_replay_check", "DRIFT");
  await act(() => result.current.mutateAsync(["f1", "f2"]));
  expect(result.current.data).toEqual(drift);
  setScenario("workflows_replay_check", "WRONG_COUNT");
  const wrong = await failure(() => result.current.mutateAsync(["f1"]));
  expect(workflowError(wrong).fields.file_ids).toEqual({
    messageKey: "errors.validation.INVALID",
    params: { expected: 2 },
  });
});

it("starts a run with one Idempotency-Key and invalidates the runs list", async () => {
  const { result, client } = setup(() => useStartWorkflowRun(ws));
  const runsKey = ["runs", ws, undefined];
  seed(client, runsKey);
  await act(() => result.current.mutateAsync(runInput));
  expect(await lastRequest()).toEqual({
    key: "k",
    body: { workflow_id: WORKFLOW_ID, version: 3, file_ids: ["f1", "f2"] },
  });
  expect(invalidated(client, runsKey)).toBe(true);
});

it("returns a drifted replay as a NEEDS_REVIEW run", async () => {
  setScenario("runs_create", "REPLAY_DRIFT");
  const { result } = setup(() => useStartWorkflowRun(ws));
  const run = await result.current.mutateAsync(runInput);
  expect(run).toMatchObject({
    state: "NEEDS_REVIEW",
    review_issues: [{ code: "INPUT_COLUMNS_MISSING" }],
  });
});

it.each(["IDEMPOTENCY_KEY_MISMATCH", "RATE_LIMITED", "NOT_FOUND"])(
  "maps a failed start: %s",
  async (scenario) => {
    setScenario("runs_create", scenario);
    const { result } = setup(() => useStartWorkflowRun(ws));
    const error = await failure(() => result.current.mutateAsync(runInput));
    expect(workflowError(error).messageKey).toBe(`errors.problem.${scenario}`);
  },
);
