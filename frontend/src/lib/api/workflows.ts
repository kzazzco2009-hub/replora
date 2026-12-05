import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import { errorCodeMessageKey, mapProblem } from "./error-messages";
import { mapFieldErrors, type MappedFieldErrors } from "./field-errors";
import { isApiError } from "./problem";
import type { components, operations } from "./schema";

export type Workflow = components["schemas"]["Workflow"];
export type WorkflowDetail = components["schemas"]["WorkflowDetail"];
export type WorkflowVersion = components["schemas"]["WorkflowVersion"];
type ListWorkflowsParams = NonNullable<
  operations["workflows_list"]["parameters"]["query"]
> & { workspaceId: string };

const base = "/api/v1/workspaces/{ws_id}/workflows" as const;

/** Prefix of every workflow query (list, detail, versions) of one workspace. */
export const workflowsKey = (wsId: string) => ["workflows", wsId] as const;
export const workflowKey = (wsId: string, id: string) =>
  [...workflowsKey(wsId), "detail", id] as const;

export async function listWorkflows(
  { workspaceId, cursor, limit, q }: ListWorkflowsParams,
  signal?: AbortSignal,
) {
  const { data } = await getApiClient().GET(base, {
    params: { path: { ws_id: workspaceId }, query: { cursor, limit, q } },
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
