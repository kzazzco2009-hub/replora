import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getApiClient } from "./client";
import { meQueryKey } from "./use-me";
import type { components } from "./schema";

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
