import { http, HttpResponse } from "msw";
import type { Invitation } from "../../../src/lib/api/invitations";
import { getScenario } from "../scenarios";

export const invitations: Invitation[] = [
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

export const invitationsHandlers = [
  http.get("/api/v1/workspaces/:ws_id/invitations", () => {
    const scenario = getScenario("invitations_list");
    if (scenario === "RATE_LIMITED") {
      return HttpResponse.json(
        {
          type: "about:blank",
          title: "RATE_LIMITED",
          status: 429,
          code: "RATE_LIMITED",
          correlation_id: "corr-3",
          detail: "internal detail",
        },
        { status: 429 },
      );
    }
    if (scenario === "EMPTY") return HttpResponse.json([]);
    return HttpResponse.json(invitations);
  }),
];
