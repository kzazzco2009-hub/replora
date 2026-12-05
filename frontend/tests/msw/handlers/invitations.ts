import { http, HttpResponse } from "msw";
import type {
  Invitation,
  InvitationRequest,
} from "../../../src/lib/api/invitations";
import { getScenario } from "../scenarios";

const INITIAL_INVITATIONS: Invitation[] = [
  {
    id: "01937a5e-7f00-7000-8000-000000000701",
    email: "pending@example.com",
    role: "member",
    invited_by: "01937a5e-7f00-7000-8000-000000000601",
    expires_at: "2026-12-08T12:00:00Z",
    status: "pending",
  },
  {
    id: "01937a5e-7f00-7000-8000-000000000702",
    email: "revoked@example.com",
    role: "viewer",
    invited_by: "01937a5e-7f00-7000-8000-000000000601",
    expires_at: "2026-12-01T12:00:00Z",
    status: "revoked",
  },
];

export let invitations: Invitation[] = [...INITIAL_INVITATIONS];

/** Restores the fixture list after a test mutates it via POST. */
export function resetInvitations(): void {
  invitations = [...INITIAL_INVITATIONS];
}

function problem(
  status: number,
  code: string,
  retryAfter?: string,
  errors?: { path: string; code: string; params: object }[],
) {
  return HttpResponse.json(
    {
      type: "about:blank",
      title: code,
      status,
      code,
      correlation_id: "corr-3",
      detail: "internal detail",
      ...(errors ? { errors } : {}),
    },
    { status, headers: retryAfter ? { "Retry-After": retryAfter } : {} },
  );
}

export const invitationsHandlers = [
  http.get("/api/v1/workspaces/:ws_id/invitations", () => {
    const scenario = getScenario("invitations_list");
    if (scenario === "RATE_LIMITED") return problem(429, "RATE_LIMITED");
    if (scenario === "EMPTY") return HttpResponse.json([]);
    return HttpResponse.json(invitations);
  }),

  http.post("/api/v1/workspaces/:ws_id/invitations", async ({ request }) => {
    const scenario = getScenario("invitations_invite");
    if (scenario === "PERMISSION_DENIED")
      return problem(403, "PERMISSION_DENIED");
    if (scenario === "VALIDATION_FAILED") {
      return problem(422, "VALIDATION_FAILED", undefined, [
        { path: "body.email", code: "INVALID_EMAIL", params: {} },
      ]);
    }
    if (scenario === "RATE_LIMITED") return problem(429, "RATE_LIMITED", "30");
    if (scenario === "NETWORK_ERROR") return HttpResponse.error();

    const body = (await request.json()) as InvitationRequest;
    const invitation: Invitation = {
      id: "01937a5e-7f00-7000-8000-000000000703",
      email: body.email,
      role: body.role,
      invited_by: "01937a5e-7f00-7000-8000-000000000601",
      expires_at: "2026-12-15T12:00:00Z",
      status: "pending",
    };
    invitations = [...invitations, invitation];
    return HttpResponse.json(invitation, { status: 201 });
  }),

  http.delete(
    "/api/v1/workspaces/:ws_id/invitations/:invitation_id",
    ({ params }) => {
      const scenario = getScenario("invitations_revoke");
      if (scenario === "PERMISSION_DENIED")
        return problem(403, "PERMISSION_DENIED");
      if (scenario === "NOT_FOUND") return problem(404, "NOT_FOUND");
      if (scenario === "RATE_LIMITED")
        return problem(429, "RATE_LIMITED", "30");
      if (scenario === "NETWORK_ERROR") return HttpResponse.error();

      invitations = invitations.filter(
        (invitation) => invitation.id !== params.invitation_id,
      );
      return new HttpResponse(null, { status: 204 });
    },
  ),
];
