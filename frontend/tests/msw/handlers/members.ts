import { http, HttpResponse } from "msw";
import type { Member } from "../../../src/lib/api/members";
import { getScenario } from "../scenarios";

export const members: Member[] = [
  {
    user_id: "01937a5e-7f00-7000-8000-000000000601",
    email: "owner@example.com",
    display_name: "Owner Ω",
    role: "owner",
  },
  {
    user_id: "01937a5e-7f00-7000-8000-000000000602",
    email: "admin@example.com",
    display_name: "Admin عادل",
    role: "admin",
  },
];

export const membersHandlers = [
  http.get("/api/v1/workspaces/:ws_id/members", () => {
    const scenario = getScenario("members_list");
    if (scenario === "RATE_LIMITED") {
      return HttpResponse.json(
        {
          type: "about:blank",
          title: "Rate limited",
          status: 429,
          code: "RATE_LIMITED",
          correlation_id: "corr-1",
          detail: "internal detail",
        },
        { status: 429 },
      );
    }
    if (scenario === "EMPTY") return HttpResponse.json([]);
    return HttpResponse.json(members);
  }),
];
