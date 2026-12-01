import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "./client";
import type { components } from "./schema";

export type Invitation = components["schemas"]["Invitation"];
export type InvitationRequest = components["schemas"]["InvitationRequest"];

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

export async function createInvitation(
  workspaceId: string,
  body: InvitationRequest,
): Promise<Invitation> {
  const { data } = await getApiClient().POST(
    "/api/v1/workspaces/{ws_id}/invitations",
    { params: { path: { ws_id: workspaceId } }, body },
  );
  if (!data) throw new Error("Missing invitation response");
  return data;
}

export function useCreateInvitation(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: InvitationRequest) =>
      createInvitation(workspaceId, body),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: invitationsQueryKey(workspaceId) }),
  });
}
