import { http, HttpResponse } from "msw";
import type {
  ReplayCheck,
  Workflow,
  WorkflowDetail,
  WorkflowVersion,
} from "../../../src/lib/api/workflows";
import { getScenario } from "../scenarios";
import { problem, run } from "./runs";

export const workflowsCursor = "older+/=workflows";
export const listedWorkflows: Workflow[] = [
  "Daily طلبات",
  "Weekly orders",
  "Month-end",
].map((name, index) => ({
  id: `01937a5e-7f00-7000-8000-00000000060${index + 1}`,
  name,
  latest_version: index + 2,
  created_by: "01937a5e-7f00-7000-8000-000000000001",
  created_at: "2026-11-27T09:00:00Z",
}));

/** The one workflow with a history: three versions. */
export const [, severalVersions] = listedWorkflows;
export const WORKFLOW_ID = severalVersions.id;
const input = (name: string, columns: string[]) => ({
  name,
  label: null,
  artifact_type: "TabularArtifact" as const,
  columns,
  targets: [{ node_id: "read", port: "file" }],
});
export const inputs = [
  input("orders", ["order_id", "amount"]),
  input("payments", ["order_id", "paid"]),
];
export const workflowDetail: WorkflowDetail = {
  ...severalVersions,
  latest_version: 3,
  versions: [1, 2, 3].map((version) => ({
    version,
    plan_hash: String(version).repeat(64),
    created_at: `2026-11-2${version}T09:00:00Z`,
  })),
};
const versionOf = (version: number): WorkflowVersion => ({
  workflow_id: WORKFLOW_ID,
  version,
  definition: {
    ...run.definition,
    inputs,
    workflow_id: WORKFLOW_ID,
    workflow_version: version,
  },
  plan_hash: String(version).repeat(64),
  created_at: `2026-11-2${version}T09:00:00Z`,
});
export const drift: ReplayCheck = {
  compatible: false,
  drift: [
    {
      input: "orders",
      expected_columns: ["order_id", "amount"],
      found_columns: ["order_id", "Amount "],
      suggestions: [{ expected: "amount", found: "Amount " }],
    },
  ],
};
const issue = (path: string, code: string, params = {}) => ({
  path,
  code,
  params,
});
const invalid = (path: string, params = {}) => ({
  status: 422,
  code: "VALIDATION_FAILED",
  errors: [issue(path, "INVALID", params)],
});
const failures: Record<
  string,
  { status: number; code: string; errors?: object[] }
> = {
  NOT_FOUND: { status: 404, code: "NOT_FOUND" },
  PERMISSION_DENIED: { status: 403, code: "PERMISSION_DENIED" },
  RATE_LIMITED: { status: 429, code: "RATE_LIMITED" },
  BASE_VERSION_STALE: { status: 409, code: "BASE_VERSION_STALE" },
  DRAFT_INVALID: {
    status: 422,
    code: "DRAFT_INVALID",
    errors: [issue("nodes/0", "MISSING")],
  },
  WRONG_COUNT: invalid("body.file_ids", { expected: 2 }),
  BAD_NAME: invalid("body.name"),
  BAD_MAPPING: invalid("body.mapping.orders.amount"),
};
/** The problem response for the named scenario of one endpoint, if it has one. */
const fail = (key: string) => {
  const failure = failures[getScenario(key)];
  return (
    failure && problem(failure.status, failure.code, { errors: failure.errors })
  );
};

/** Saves by `Idempotency-Key`, as the backend keeps them: the request and its workflow. */
const saves = new Map<string, { request: string; workflow: Workflow }>();

const path = "/api/v1/workspaces/:ws_id/workflows";
export const workflowsHandlers = [
  http.get(path, ({ request }) => {
    const scenario = getScenario("workflows_list");
    if (scenario === "RATE_LIMITED") return problem(429, scenario);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase() ?? "";
    const cursor = searchParams.get("cursor");
    const limit = Number(searchParams.get("limit") ?? 2);
    // No run has been saved here, so `run_id` matches nothing.
    const matching =
      scenario === "EMPTY" || searchParams.has("run_id")
        ? []
        : listedWorkflows.filter(({ name }) => name.toLowerCase().includes(q));
    return HttpResponse.json({
      items:
        cursor === workflowsCursor
          ? matching.slice(limit)
          : matching.slice(0, limit),
      next_cursor: !cursor && matching.length > limit ? workflowsCursor : null,
    });
  }),
  http.post(path, async ({ request }) => {
    const body = (await request.json()) as { name: string };
    const failure = fail("workflows_create");
    if (failure) return failure;
    const key = request.headers.get("Idempotency-Key");
    const saved = key ? saves.get(key) : undefined;
    if (saved && saved.request !== JSON.stringify(body)) {
      return problem(409, "IDEMPOTENCY_KEY_MISMATCH");
    }
    const workflow = saved?.workflow ?? {
      ...listedWorkflows[0],
      id: crypto.randomUUID(),
      name: body.name,
      latest_version: 1,
    };
    if (key) saves.set(key, { request: JSON.stringify(body), workflow });
    return HttpResponse.json(workflow, { status: 201 });
  }),
  http.get(`${path}/:id`, ({ params }) =>
    params.id === WORKFLOW_ID
      ? (fail("workflows_get") ?? HttpResponse.json(workflowDetail))
      : problem(404, "NOT_FOUND"),
  ),
  http.delete(`${path}/:id`, () => {
    return fail("workflows_delete") ?? new HttpResponse(null, { status: 204 });
  }),
  http.get(`${path}/:id/versions/:version`, ({ params }) => {
    const version = Number(params.version);
    return version >= 1 && version <= 3
      ? (fail("workflows_get_version") ?? HttpResponse.json(versionOf(version)))
      : problem(404, "NOT_FOUND");
  }),
  http.post(`${path}/:id/replay-check`, () => {
    const scenario = getScenario("workflows_replay_check");
    if (scenario === "DRIFT") return HttpResponse.json(drift);
    return (
      fail("workflows_replay_check") ??
      HttpResponse.json({ compatible: true, drift: [] })
    );
  }),
  http.post(`${path}/:id/versions`, () => {
    return (
      fail("workflows_create_version") ??
      HttpResponse.json(versionOf(4), { status: 201 })
    );
  }),
];
