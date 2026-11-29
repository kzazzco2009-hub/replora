import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components } from "./schema";

export type Member = components["schemas"]["Member"];
export type UpdateMemberRequest = components["schemas"]["UpdateMemberRequest"];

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

export async function updateMemberRole(
  workspaceId: string,
  userId: string,
  role: UpdateMemberRequest["role"],
): Promise<Member> {
  const { data } = await getApiClient().PATCH(
    "/api/v1/workspaces/{ws_id}/members/{user_id}",
    {
      params: { path: { ws_id: workspaceId, user_id: userId } },
      body: { role },
    },
  );
  if (!data) throw new Error("Missing updated member response");
  return data;
}

export function useUpdateMemberRole(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      role,
    }: {
      userId: string;
      role: UpdateMemberRequest["role"];
    }) => updateMemberRole(workspaceId, userId, role),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: membersQueryKey(workspaceId) }),
  });
}

export async function removeMember(
  workspaceId: string,
  userId: string,
): Promise<void> {
  await getApiClient().DELETE("/api/v1/workspaces/{ws_id}/members/{user_id}", {
    params: { path: { ws_id: workspaceId, user_id: userId } },
  });
}

export function useRemoveMember(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => removeMember(workspaceId, userId),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: membersQueryKey(workspaceId) }),
  });
}
