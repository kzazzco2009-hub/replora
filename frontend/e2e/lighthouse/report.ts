import type { Result } from "lighthouse";

/** NFR-4 (mobile) and NFR-5 and NFR-8 in docs/testing.md. INP has no lab value; TBT is shown. */
const targets = {
  performance: 90,
  accessibility: 95,
  "best-practices": 95,
  lcp: 2.5,
  cls: 0.05,
  js: 200,
};

export interface Row {
  screen: string;
  locale: string;
  preset: "mobile" | "desktop";
  lhr: Result;
}

const score = (lhr: Result, id: string) =>
  Math.round((lhr.categories[id].score ?? 0) * 100);
const value = (lhr: Result, id: string) => lhr.audits[id].numericValue ?? 0;

type Request = { resourceType?: string; transferSize?: number };

/** Compressed JavaScript the page downloaded while loading, in KB. */
function scriptKb(lhr: Result) {
  const details = lhr.audits["network-requests"].details;
  const items = (
    details && "items" in details ? details.items : []
  ) as Request[];
  const bytes = items
    .filter((item) => item.resourceType === "Script")
    .reduce((sum, item) => sum + (item.transferSize ?? 0), 0);
  return Math.round(bytes / 1024);
}

function metrics(lhr: Result) {
  return {
    performance: score(lhr, "performance"),
    accessibility: score(lhr, "accessibility"),
    "best-practices": score(lhr, "best-practices"),
    seo: score(lhr, "seo"),
    lcp: value(lhr, "largest-contentful-paint") / 1000,
    cls: value(lhr, "cumulative-layout-shift"),
    tbt: value(lhr, "total-blocking-time"),
    js: scriptKb(lhr),
  };
}

/** What a screen misses of NFR-4, NFR-5 and NFR-8; a report only, nothing fails on it. */
export function misses({ preset, lhr }: Row) {
  const m = metrics(lhr);
  const scores =
    preset === "mobile"
      ? (["performance", "accessibility", "best-practices"] as const)
          .filter((id) => m[id] < targets[id])
          .map((id) => `${id} ${m[id]}`)
      : [];
  return [
    ...scores,
    ...(m.lcp >= targets.lcp ? [`LCP ${m.lcp.toFixed(1)} s`] : []),
    ...(m.cls >= targets.cls ? [`CLS ${m.cls.toFixed(2)}`] : []),
    ...(m.js >= targets.js ? [`JS ${m.js} KB`] : []),
  ];
}

/** The failed audits that cost the most: insights by estimated saving, then weighted checks. */
function causes(lhr: Result) {
  const saving = (id: string) => {
    const s = lhr.audits[id].metricSavings ?? {};
    return (s.LCP ?? 0) + (s.FCP ?? 0) + (s.TBT ?? 0) + (s.CLS ?? 0) * 1000;
  };
  const failed = (id: string) => (lhr.audits[id].score ?? 1) < 0.9;
  const performance = lhr.categories.performance.auditRefs
    .filter((ref) => ref.group !== "metrics" && failed(ref.id))
    .map((ref) => ref.id)
    .sort((a, b) => saving(b) - saving(a));
  const checks = ["accessibility", "best-practices"].flatMap((category) =>
    lhr.categories[category].auditRefs
      .filter((ref) => ref.weight > 0 && failed(ref.id))
      .map((ref) => ref.id),
  );
  return [...checks, ...performance].slice(0, 3).map((id) => {
    const audit = lhr.audits[id];
    const extra = audit.displayValue ? ` (${audit.displayValue})` : "";
    return `${audit.title}${extra}`;
  });
}

export function summary(rows: Row[]) {
  const table = rows.map((row) => {
    const m = metrics(row.lhr);
    return `| ${row.screen} | ${row.locale} | ${row.preset} | ${m.performance} | ${m.accessibility} | ${m["best-practices"]} | ${m.seo} | ${m.lcp.toFixed(1)} | ${m.cls.toFixed(3)} | ${Math.round(m.tbt)} | ${m.js} |`;
  });
  const below = rows
    .filter((row) => misses(row).length)
    .map(
      (row) =>
        `- **${row.screen} ${row.locale} ${row.preset}:** ${misses(row).join(", ")}. Causes: ${causes(row.lhr).join("; ")}.`,
    );
  return [
    "| Screen | Lang | Preset | Perf | A11y | Best | SEO | LCP s | CLS | TBT ms | JS KB |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...table,
    "",
    "Below target:",
    ...below,
    "",
  ].join("\n");
}
