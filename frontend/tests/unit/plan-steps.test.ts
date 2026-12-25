import { describe, expect, it } from "vitest";
import {
  insertStep,
  isRemovable,
  removeStep,
  tableLinks,
} from "../../src/components/features/describe/plan-steps";
import { columnsInto } from "../../src/components/features/describe/step-columns";
import type { Draft } from "../../src/lib/api/drafts";

type Definition = Draft["definition"];
type Params = Definition["nodes"][number]["params"];

const node = (id: string, operation: string, params: Params = {}) => ({
  id,
  operation: { id: operation, version: 1 },
  params,
});
const edge = (source: string, target: string, port = "table") => ({
  source: { node_id: source, port: "table" },
  target: { node_id: target, port },
});
const input = (name: string, columns: string[], target: string) => ({
  name,
  label: `${name}.csv`,
  artifact_type: "RawFile" as const,
  columns,
  targets: [{ node_id: target, port: "file" }],
});

function chain(operation = "filter_rows", params: Params = {}) {
  return {
    nodes: [
      node("file", "parse_csv"),
      node("step", operation, params),
      node("export", "export_csv"),
    ],
    edges: [edge("file", "step"), edge("step", "export")],
    inputs: [input("orders", ["id", "city", "amount"], "file")],
    outputs: [],
  } as unknown as Definition;
}

describe("adding and removing steps", () => {
  it("puts a step on the link after the chosen one", () => {
    const { definition, nodeId } = insertStep(chain(), "step", {
      id: "sort_rows",
      version: 1,
    });
    expect(nodeId).toBe("added_1");
    expect(definition.nodes.map(({ id }) => id)).toEqual([
      "file",
      "step",
      "added_1",
      "export",
    ]);
    expect(definition.edges).toEqual([
      edge("file", "step"),
      edge("step", "added_1"),
      edge("added_1", "export"),
    ]);
  });

  it("gives each new step its own id", () => {
    const sort = { id: "sort_rows", version: 1 };
    const first = insertStep(chain(), "file", sort).definition;
    expect(insertStep(first, "file", sort).nodeId).toBe("added_2");
  });

  it("keeps the port a later step reads on", () => {
    const plan = chain("lookup_columns");
    plan.edges = [edge("file", "step", "lookup"), edge("step", "export")];
    const { definition } = insertStep(plan, "file", {
      id: "dedupe_rows",
      version: 1,
    });
    expect(definition.edges[1]).toEqual(edge("added_1", "step", "lookup"));
  });

  it("removing an added step gives the plan back", () => {
    const plan = chain();
    const { definition, nodeId } = insertStep(plan, "file", {
      id: "sort_rows",
      version: 1,
    });
    expect(removeStep(definition, nodeId)).toEqual(plan);
  });

  it("only a plain table step can go", () => {
    expect(isRemovable(chain(), "step")).toBe(true);
    expect(isRemovable(chain(), "file")).toBe(false);
    expect(isRemovable(chain(), "export")).toBe(false);
    expect(isRemovable(chain("lookup_columns"), "step")).toBe(false);
  });

  it("a plan that never carries a table has no place for a step", () => {
    const plan = chain();
    plan.edges = [];
    expect(tableLinks(plan)).toEqual([]);
  });
});

describe("the columns after a step", () => {
  it.each<[string, Params, string[] | undefined]>([
    ["filter_rows", { column: "id" }, ["id", "city", "amount"]],
    ["select_columns", {}, ["id", "city", "amount"]],
    ["select_columns", { columns: ["amount", "id"] }, ["amount", "id"]],
    ["select_columns", { columns: ["id"], mode: "drop" }, ["city", "amount"]],
    [
      "split_column",
      { column: "city", into: ["a", "b"] },
      ["id", "a", "b", "amount"],
    ],
    [
      "split_column",
      { column: "city", into: ["a"], keep_original: true },
      ["id", "city", "a", "amount"],
    ],
    ["merge_columns", { columns: ["id", "city"], into: "x" }, ["amount", "x"]],
    ["compute_column", { into: "vat" }, ["id", "city", "amount", "vat"]],
    [
      "map_columns",
      { source: ["id"], target: ["no"] },
      ["no", "city", "amount"],
    ],
    [
      "group_rows",
      { by: ["city"], sum: ["amount"] },
      ["city", "count", "amount (sum)"],
    ],
    [
      "group_rows",
      { by: ["city"], period_column: "id", count: false },
      ["city", "id (month)"],
    ],
    ["pivot_table", { rows: "city" }, undefined],
  ])("%s %j", (operation, params, columns) => {
    expect(columnsInto(chain(operation, params), "export")).toEqual(columns);
  });

  it("an unknown table stays unknown through the next step", () => {
    const { definition } = insertStep(chain("pivot_table"), "step", {
      id: "sort_rows",
      version: 1,
    });
    expect(columnsInto(definition, "export")).toBeUndefined();
  });
});
