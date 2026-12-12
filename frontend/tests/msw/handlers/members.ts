import { http, HttpResponse } from "msw";
import type { Member } from "../../../src/lib/api/members";
import { getScenario } from "../scenarios";

function freshMembers(): Member[] {
  return [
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
    {
      user_id: "01937a5e-7f00-7000-8000-000000000603",
      email: "member@example.com",
      display_name: "Member Mona منى",
      role: "member",
    },
  ];
}

export let members: Member[] = freshMembers();

/** Restores the fixture list after a test mutates it via PATCH/DELETE. */
export function resetMembers(): void {
  members = freshMembers();
}

/** A second admin, for testing that an admin can't manage another admin's row. */
export const secondAdmin: Member = {
  user_id: "01937a5e-7f00-7000-8000-000000000604",
  email: "admin2@example.com",
  display_name: "Admin Hana هناء",
  role: "admin",
};

function problem(status: number, code: string) {
  return HttpResponse.json(
    {
      type: "about:blank",
      title: code,
      status,
      code,
      correlation_id: "corr-2",
      detail: "internal detail",
    },
    { status },
  );
}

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
    if (scenario === "TWO_ADMINS") {
      return HttpResponse.json([...members, secondAdmin]);
    }
    return HttpResponse.json(members);
  }),

  http.patch(
    "/api/v1/workspaces/:ws_id/members/:user_id",
    async ({ request, params }) => {
      const scenario = getScenario("members_update");
      if (scenario === "PERMISSION_DENIED")
        return problem(403, "PERMISSION_DENIED");
      if (scenario === "NOT_FOUND") return problem(404, "NOT_FOUND");
      if (scenario === "VALIDATION_FAILED")
        return problem(422, "VALIDATION_FAILED");

      const body = (await request.json()) as { role: Member["role"] };
      const member = members.find((m) => m.user_id === params.user_id);
      if (!member) return problem(404, "NOT_FOUND");
      member.role = body.role;
      return HttpResponse.json(member);
    },
  ),

  http.delete("/api/v1/workspaces/:ws_id/members/:user_id", ({ params }) => {
    const scenario = getScenario("members_remove");
    if (scenario === "PERMISSION_DENIED")
      return problem(403, "PERMISSION_DENIED");
    if (scenario === "NOT_FOUND") return problem(404, "NOT_FOUND");

    members = members.filter((m) => m.user_id !== params.user_id);
    return new HttpResponse(null, { status: 204 });
  }),
];
