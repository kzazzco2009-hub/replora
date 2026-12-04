import { getApiClient } from "./client";

/** `DELETE /auth/me`: schedules deletion after the grace period (202) and revokes the sessions. */
export async function deleteAccount(password: string): Promise<void> {
  await getApiClient().DELETE("/api/v1/auth/me", { body: { password } });
}
