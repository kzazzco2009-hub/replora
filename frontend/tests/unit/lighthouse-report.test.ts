import type { Result } from "lighthouse";
import { describe, expect, it } from "vitest";
import { misses, summary, type Row } from "../../e2e/lighthouse/report";

/** One run of a page whose other numbers are all fine. */
function run(lcp: number, cls = 0) {
  const good = { score: 1, auditRefs: [] };
  return {
    categories: {
      performance: good,
      accessibility: good,
      "best-practices": good,
      seo: good,
    },
    audits: {
      "largest-contentful-paint": { numericValue: lcp },
      "cumulative-layout-shift": { numericValue: cls },
      "total-blocking-time": { numericValue: 0 },
      "network-requests": {},
    },
  } as unknown as Result;
}
const row = (...lhrs: Result[]): Row => ({
  screen: "home",
  locale: "en",
  preset: "mobile",
  lhrs,
});

describe("the Lighthouse targets", () => {
  it("count the median of each number, not one run's", () => {
    expect(misses(row(run(3000), run(870), run(860, 0.2)))).toEqual([]);
  });

  it("fail when most runs miss one", () => {
    expect(misses(row(run(3000), run(870), run(3100)))).toEqual(["LCP 3.0 s"]);
    expect(misses(row(run(800, 0.2), run(800), run(800, 0.1)))).toEqual([
      "CLS 0.10",
    ]);
  });

  it("show every run's LCP, so an outlier stays visible", () => {
    expect(summary([row(run(3000), run(870), run(860))])).toContain(
      "| 0.9 (3.0, 0.9, 0.9) |",
    );
  });
});
