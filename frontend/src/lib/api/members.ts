import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components } from "./schema";

export type Member = components["schemas"]["Member"];

export function membersQueryKey(workspaceId: string) {
  return ["members", workspaceId] as const;
}

export async function listMembers(workspaceId: string): Promise<Member[]> {
  const { data } = await getApiClient().GET(
    "/api/v1/workspaces/{ws_id}/members",
    { params: { path: { ws_id: workspaceId } } },
  );
  if (!data) throw new Error("Missing members response");
  return data;
}

export function useMembers(workspaceId: string) {
  return useQuery({
    queryKey: membersQueryKey(workspaceId),
    queryFn: () => listMembers(workspaceId),
  });
}
