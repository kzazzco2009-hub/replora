import { describe, expect, it } from "vitest";
import {
  BUDGET_KB,
  measure,
  overBudget,
  type RouteStat,
} from "../../scripts/budgets";

const kb = (n: number) => n * 1024;
const sizes: Record<string, number> = {
  "a.js": kb(120),
  "b.js": kb(60),
  "c.js": kb(30),
};
const stats: RouteStat[] = [
  { route: "/[locale]/new-run", firstLoadChunkPaths: ["a.js", "b.js", "c.js"] },
  { route: "/[locale]/runs", firstLoadChunkPaths: ["a.js", "b.js"] },
  { route: "/[locale]/sign-in", firstLoadChunkPaths: ["a.js", "b.js", "c.js"] },
];

describe("route budgets (NFR-8)", () => {
  const rows = measure(stats, (chunk) => sizes[chunk]!);

  it("adds the gzip size of a route's chunks, largest first", () => {
    expect(rows.map((row) => [row.route, row.kb])).toEqual([
      ["/[locale]/new-run", 210],
      ["/[locale]/sign-in", 210],
      ["/[locale]/runs", 180],
    ]);
  });

  it("holds only signed-in pages to the budget", () => {
    expect(BUDGET_KB).toBe(200);
    expect(overBudget(rows).map((row) => row.route)).toEqual([
      "/[locale]/new-run",
    ]);
  });

  it("counts a route at exactly the budget as over, like the Lighthouse report", () => {
    const at = measure(
      [{ route: "/[locale]", firstLoadChunkPaths: ["x.js"] }],
      () => kb(BUDGET_KB),
    );
    expect(overBudget(at)).toHaveLength(1);
  });
});
