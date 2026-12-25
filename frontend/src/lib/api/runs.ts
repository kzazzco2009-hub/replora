import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import { mapProblem } from "./error-messages";
import { mapFieldErrors } from "./field-errors";
import { isApiError } from "./problem";
import type { components, operations } from "./schema";

export type Run = components["schemas"]["Run"];
export type RunIssue = components["schemas"]["Issue"];
export type Operation = components["schemas"]["OperationContract"];

type RunsListParams = NonNullable<
  operations["runs_list"]["parameters"]["query"]
> & {
  workspaceId: string;
};

export async function listRuns(
  { workspaceId, cursor, limit, state }: RunsListParams,
  signal?: AbortSignal,
) {
  const { data } = await getApiClient().GET("/api/v1/workspaces/{ws_id}/runs", {
    params: { path: { ws_id: workspaceId }, query: { cursor, limit, state } },
    signal,
  });
  if (!data) throw new Error("Missing runs list response");
  return data;
}

export function useRuns(workspaceId: string, state?: Run["state"]) {
  return useInfiniteQuery({
    queryKey: ["runs", workspaceId, state],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam: cursor, signal }) =>
      listRuns({ workspaceId, cursor, state }, signal),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

interface RunWrite {
  wsId: string;
  idempotencyKey: string;
}

type RunBody =
  | components["schemas"]["RunFromDraft"]
  | components["schemas"]["RunFromWorkflow"];

async function postRun(body: RunBody, options: RunWrite): Promise<Run> {
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/runs",
    {
      params: {
        path: { ws_id: options.wsId },
        header: { "Idempotency-Key": options.idempotencyKey },
      },
      body,
    },
  );
  if (!data) throw new Error("Missing run response");
  return data;
}

export const createRun = (draftId: string, options: RunWrite) =>
  postRun({ draft_id: draftId }, options);

/** Replays a saved workflow version on new files; `file_ids[i]` feeds input `i`. */
export const createWorkflowRun = (
  body: components["schemas"]["RunFromWorkflow"],
  options: RunWrite,
) => postRun(body, options);

export const runQueryKey = (wsId: string, runId: string) =>
  ["run", wsId, runId] as const;

export function useRun(
  wsId: string,
  runId: string,
  { pollApproval = false } = {},
) {
  return useQuery<Run>({
    queryKey: runQueryKey(wsId, runId),
    refetchInterval: ({ state }) =>
      pollApproval && state.data?.state === "AWAITING_APPROVAL" ? 5_000 : false,
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(
        "/api/v1/workspaces/{ws_id}/runs/{run_id}",
        {
          params: { path: { ws_id: wsId, run_id: runId } },
          signal,
        },
      );
      if (!data) throw new Error("Missing run response");
      return data;
    },
  });
}

export async function approveRun(
  runId: string,
  planHash: string,
  options: RunWrite,
): Promise<Run> {
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/runs/{run_id}/approve",
    {
      params: {
        path: { ws_id: options.wsId, run_id: runId },
        header: { "Idempotency-Key": options.idempotencyKey },
      },
      body: { plan_hash: planHash },
    },
  );
  if (!data) throw new Error("Missing approved run response");
  return data;
}

// TODO: Replace these local types with generated types once #134 is in the schema.
type JsonScalar = string | number | boolean | null;
type ReviewOption =
  JsonScalar | ReviewOption[] | { [key: string]: ReviewOption };
type ReviewChoice = Pick<RunIssue, "code" | "path"> & { value: ReviewOption };
type ResolveRequest = { plan_hash: string; choices: ReviewChoice[] };
type ResolveInput = Pick<ResolveRequest, "choices"> & {
  planHash: string;
  idempotencyKey: string;
};

export function reviewOptions(issue: RunIssue): ReviewOption[] | undefined {
  const options = issue.params?.options;
  return Array.isArray(options) ? (options as ReviewOption[]) : undefined;
}

export async function resolveRun(
  wsId: string,
  runId: string,
  { planHash, choices, idempotencyKey }: ResolveInput,
): Promise<Run> {
  const body: ResolveRequest = { plan_hash: planHash, choices };
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/runs/{run_id}/resolve",
    {
      params: {
        path: { ws_id: wsId, run_id: runId },
        header: { "Idempotency-Key": idempotencyKey },
      },
      body,
    },
  );
  if (!data) throw new Error("Missing resolved run response");
  return data;
}

export const operationsQueryKey = ["operations"] as const;

export function useOperations() {
  return useQuery({
    queryKey: operationsQueryKey,
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET("/api/v1/operations", {
        signal,
      });
      if (!data) throw new Error("Missing operations response");
      return data;
    },
  });
}

export async function cancelRun(wsId: string, runId: string): Promise<Run> {
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/runs/{run_id}/cancel",
    { params: { path: { ws_id: wsId, run_id: runId } } },
  );
  if (!data) throw new Error("Missing cancelled run response");
  return data;
}

export function progressErrorKey(error: unknown) {
  if (!isApiError(error)) return "runProgress.requestFailed";
  return error.problem.status === 429
    ? "errors.problem.RATE_LIMITED"
    : mapProblem(error.problem).messageKey;
}

export function runErrorMessages(error: unknown) {
  if (!isApiError(error)) return [{ messageKey: "runReview.requestFailed" }];
  if (error.problem.status === 429) {
    return [{ messageKey: "errors.problem.RATE_LIMITED" }];
  }
  const message = mapProblem(error.problem);
  if (error.problem.status !== 422) return [message];

  const fields = mapFieldErrors(error.problem);
  return [message, ...fields.form, ...Object.values(fields.fields)];
}
