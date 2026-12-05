import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "./client";
import { isApiError } from "./problem";
import type { components } from "./schema";
import { meQueryKey } from "./use-me";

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

/** A 404 means the invitation is already gone, which a revoke treats as done. */
export async function revokeInvitation(
  workspaceId: string,
  invitationId: string,
): Promise<void> {
  try {
    await getApiClient().DELETE(
      "/api/v1/workspaces/{ws_id}/invitations/{invitation_id}",
      {
        params: { path: { ws_id: workspaceId, invitation_id: invitationId } },
      },
    );
  } catch (error) {
    if (isApiError(error) && error.problem.code === "NOT_FOUND") return;
    throw error;
  }
}

export function useRevokeInvitation(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      revokeInvitation(workspaceId, invitationId),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: invitationsQueryKey(workspaceId) }),
  });
}

export async function acceptInvitation(
  token: string,
): Promise<components["schemas"]["Workspace"]> {
  const { data } = await getApiClient().POST("/api/v1/invitations/accept", {
    body: { token },
  });
  if (!data) throw new Error("Missing workspace response");
  return data;
}

/** Joining a workspace changes the signed-in user's memberships. */
export function useAcceptInvitation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => acceptInvitation(token),
    onSuccess: () => client.invalidateQueries({ queryKey: meQueryKey }),
  });
}
