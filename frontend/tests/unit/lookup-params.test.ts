import { describe, expect, it } from "vitest";
import { feedingColumns } from "../../src/components/features/describe/param-values";
import type { Draft } from "../../src/lib/api/drafts";

const edge = (from: string, to: string, port: string) => ({
  source: { node_id: from, port: "table" },
  target: { node_id: to, port },
});
const definition = {
  nodes: ["left", "right", "clean", "step"].map((id) => ({
    id,
    operation: { id: id === "clean" ? "clean_text" : "parse_csv" },
  })),
  inputs: [
    { columns: ["order", "customer"], targets: [{ node_id: "left" }] },
    { columns: ["customer", "city"], targets: [{ node_id: "right" }] },
  ],
  edges: [
    edge("left", "clean", "table"),
    edge("clean", "step", "table"),
    edge("right", "step", "lookup"),
  ],
} as unknown as Draft["definition"];

describe("columns a lookup step offers", () => {
  it("are the ones of the file on that port", () => {
    expect(feedingColumns(definition, "step", "lookup")).toEqual([
      "customer",
      "city",
    ]);
    expect(feedingColumns(definition, "step", "table")).toEqual([
      "order",
      "customer",
    ]);
  });

  it("are every file's when no port is named", () => {
    expect(feedingColumns(definition, "step")).toEqual([
      "order",
      "customer",
      "city",
    ]);
  });
});
