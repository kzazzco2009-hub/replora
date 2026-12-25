import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getApiClient } from "./client";
import { errorCodeMessageKey, mapProblem } from "./error-messages";
import { mapFieldErrors, type MappedFieldErrors } from "./field-errors";
import { isApiError } from "./problem";
import { createWorkflowRun } from "./runs";
import type { components, operations } from "./schema";

export type Workflow = components["schemas"]["Workflow"];
export type WorkflowDetail = components["schemas"]["WorkflowDetail"];
export type Schedule = components["schemas"]["Schedule"];
export type WorkflowVersion = components["schemas"]["WorkflowVersion"];
export type ReplayCheck = components["schemas"]["ReplayCheck"];
export type InputDrift = components["schemas"]["InputDrift"];
/** Per input: expected column -> the column found in the new file. */
export type ColumnMapping =
  components["schemas"]["WorkflowVersionCreate"]["mapping"];
type ListWorkflowsParams = NonNullable<
  operations["workflows_list"]["parameters"]["query"]
> & { workspaceId: string };

const base = "/api/v1/workspaces/{ws_id}/workflows" as const;

/** Prefix of every workflow query (list, detail, versions) of one workspace. */
export const workflowsKey = (wsId: string) => ["workflows", wsId] as const;
export const workflowKey = (wsId: string, id: string) =>
  [...workflowsKey(wsId), "detail", id] as const;

export async function listWorkflows(
  { workspaceId, cursor, limit, q, run_id }: ListWorkflowsParams,
  signal?: AbortSignal,
) {
  const { data } = await getApiClient().GET(base, {
    params: {
      path: { ws_id: workspaceId },
      query: { cursor, limit, q, run_id },
    },
    signal,
  });
  if (!data) throw new Error("Missing workflows list response");
  return data;
}

export function useWorkflows(workspaceId: string, q?: string) {
  return useInfiniteQuery({
    queryKey: ["workflows", workspaceId, q],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam: cursor, signal }) =>
      listWorkflows({ workspaceId, cursor, q }, signal),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/** The newest workflow saved from this run and not deleted since, or `null`. */
export function useRunWorkflow(wsId: string, runId: string) {
  return useQuery({
    queryKey: [...workflowsKey(wsId), "run", runId],
    queryFn: async ({ signal }) => {
      const { items } = await listWorkflows(
        { workspaceId: wsId, run_id: runId, limit: 1 },
        signal,
      );
      return items[0] ?? null;
    },
  });
}

/** One workflow with its version history (oldest first). */
export function useWorkflow(wsId: string, id: string) {
  return useQuery({
    queryKey: workflowKey(wsId, id),
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(`${base}/{workflow_id}`, {
        params: { path: { ws_id: wsId, workflow_id: id } },
        signal,
      });
      if (!data) throw new Error("Missing workflow response");
      return data;
    },
  });
}

/** One immutable version with its definition (its `inputs` name the files a replay needs). */
export function useWorkflowVersion(wsId: string, id: string, version: number) {
  return useQuery({
    queryKey: [...workflowKey(wsId, id), "version", version],
    queryFn: async ({ signal }) => {
      const { data } = await getApiClient().GET(
        `${base}/{workflow_id}/versions/{version}`,
        { params: { path: { ws_id: wsId, workflow_id: id, version } }, signal },
      );
      if (!data) throw new Error("Missing workflow version response");
      return data;
    },
  });
}

/**
 * Saves a draft, or what one of its runs used, as version 1. One key per save: a retry with it
 * answers the same workflow. `onSaved` runs even if the caller's form has closed.
 */
export function useCreateWorkflow(
  wsId: string,
  onSaved?: (workflow: Workflow) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      draftId: string;
      runId?: string;
      idempotencyKey: string;
    }) => {
      const { data } = await getApiClient().POST(base, {
        params: {
          path: { ws_id: wsId },
          header: { "Idempotency-Key": input.idempotencyKey },
        },
        body: {
          name: input.name,
          draft_id: input.draftId,
          run_id: input.runId,
        },
      });
      if (!data) throw new Error("Missing created workflow response");
      return data;
    },
    onSuccess: (workflow) => {
      onSaved?.(workflow);
      return client.invalidateQueries({ queryKey: workflowsKey(wsId) });
    },
  });
}

/** Soft delete; the detail query is dropped first so it doesn't refetch into a 404. */
export function useDeleteWorkflow(wsId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await getApiClient().DELETE(`${base}/{workflow_id}`, {
        params: { path: { ws_id: wsId, workflow_id: id } },
      });
    },
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: workflowKey(wsId, id) });
      return client.invalidateQueries({ queryKey: workflowsKey(wsId) });
    },
  });
}

/** A column mapping makes version n+1; it needs a new approval. 409 if `baseVersion` isn't the latest. */
export function useCreateWorkflowVersion(wsId: string, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      baseVersion: number;
      mapping: ColumnMapping;
    }) => {
      const { data } = await getApiClient().POST(
        `${base}/{workflow_id}/versions`,
        {
          params: { path: { ws_id: wsId, workflow_id: id } },
          body: { base_version: input.baseVersion, mapping: input.mapping },
        },
      );
      if (!data) throw new Error("Missing created version response");
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: workflowsKey(wsId) }),
  });
}

/** Runs the workflow by itself on some days. It approves the plan of `plan_hash` for every run. */
export function useSaveSchedule(wsId: string, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["ScheduleSave"]) => {
      const { data } = await getApiClient().PUT(
        `${base}/{workflow_id}/schedule`,
        { params: { path: { ws_id: wsId, workflow_id: id } }, body },
      );
      if (!data) throw new Error("Missing schedule response");
      return data;
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: workflowKey(wsId, id) }),
  });
}

export function useDeleteSchedule(wsId: string, id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await getApiClient().DELETE(`${base}/{workflow_id}/schedule`, {
        params: { path: { ws_id: wsId, workflow_id: id } },
      });
    },
    onSuccess: () =>
      client.invalidateQueries({ queryKey: workflowKey(wsId, id) }),
  });
}

/** Compares new files (one per input, in order) with the latest version's columns. Changes nothing. */
export function useReplayCheck(wsId: string, id: string) {
  return useMutation({
    mutationFn: async (fileIds: string[]): Promise<ReplayCheck> => {
      const { data } = await getApiClient().POST(
        `${base}/{workflow_id}/replay-check`,
        {
          params: { path: { ws_id: wsId, workflow_id: id } },
          body: { file_ids: fileIds },
        },
      );
      if (!data) throw new Error("Missing replay-check response");
      return data;
    },
  });
}

/** Starts a run of a saved version on new files; it waits for approval. One key per user action. */
export function useStartWorkflowRun(wsId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      workflowId: string;
      version: number;
      fileIds: string[];
      idempotencyKey: string;
    }) =>
      createWorkflowRun(
        {
          workflow_id: input.workflowId,
          version: input.version,
          file_ids: input.fileIds,
        },
        { wsId, idempotencyKey: input.idempotencyKey },
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["runs", wsId] }),
  });
}

const noFields: MappedFieldErrors = { fields: {}, form: [] };

/**
 * What to show for a failed workflow call: the problem's message key, plus the
 * 422 field errors by name (`file_ids`, `mapping.<input>.<column>`). Never `detail`.
 */
export function workflowError(error: unknown) {
  if (!isApiError(error)) {
    return { messageKey: errorCodeMessageKey(), ...noFields };
  }
  const { problem } = error;
  const mapped = problem.status === 422 ? mapFieldErrors(problem) : noFields;
  return { messageKey: mapProblem(problem).messageKey, ...mapped };
}
