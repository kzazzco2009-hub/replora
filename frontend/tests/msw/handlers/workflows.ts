import { http, HttpResponse } from "msw";
import type {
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
export const versionOf = (version: number): WorkflowVersion => ({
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
const failures: Record<string, { status: number; code: string }> = {
  NOT_FOUND: { status: 404, code: "NOT_FOUND" },
  RATE_LIMITED: { status: 429, code: "RATE_LIMITED" },
};
/** The problem response for the named scenario of one endpoint, if it has one. */
const fail = (key: string) => {
  const failure = failures[getScenario(key)];
  return failure && problem(failure.status, failure.code);
};

const path = "/api/v1/workspaces/:ws_id/workflows";
export const workflowsHandlers = [
  http.get(path, ({ request }) => {
    const scenario = getScenario("workflows_list");
    if (scenario === "RATE_LIMITED") return problem(429, scenario);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase() ?? "";
    const cursor = searchParams.get("cursor");
    const limit = Number(searchParams.get("limit") ?? 2);
    const matching =
      scenario === "EMPTY"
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
  http.get(`${path}/:id`, ({ params }) =>
    params.id === WORKFLOW_ID
      ? (fail("workflows_get") ?? HttpResponse.json(workflowDetail))
      : problem(404, "NOT_FOUND"),
  ),
  http.get(`${path}/:id/versions/:version`, ({ params }) => {
    const version = Number(params.version);
    return version >= 1 && version <= 3
      ? (fail("workflows_get_version") ?? HttpResponse.json(versionOf(version)))
      : problem(404, "NOT_FOUND");
  }),
];
