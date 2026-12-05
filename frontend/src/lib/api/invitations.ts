import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components } from "./schema";

export type Invitation = components["schemas"]["Invitation"];

export function invitationsQueryKey(workspaceId: string) {
  return ["invitations", workspaceId] as const;
}

export async function listInvitations(
  workspaceId: string,
): Promise<Invitation[]> {
  const { data } = await getApiClient().GET(
    "/api/v1/workspaces/{ws_id}/invitations",
    { params: { path: { ws_id: workspaceId } } },
  );
  if (!data) throw new Error("Missing invitations response");
  return data;
}

export function useInvitations(workspaceId: string) {
  return useQuery({
    queryKey: invitationsQueryKey(workspaceId),
    queryFn: () => listInvitations(workspaceId),
  });
}
