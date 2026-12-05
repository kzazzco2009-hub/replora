import axe from "axe-core";

export interface Finding {
  rule: string;
  impact: string;
  nodes: number;
  help: string;
}

/**
 * Serious and critical axe violations inside `container`.
 *
 * `color-contrast` is off: jsdom has no layout or stylesheet, so axe cannot
 * compute colours. Contrast is covered by the token contrast test (T11.3).
 */
export async function seriousViolations(
  container: Element,
): Promise<Finding[]> {
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
    resultTypes: ["violations"],
  });
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      rule: v.id,
      impact: String(v.impact),
      nodes: v.nodes.length,
      help: v.help,
    }));
}
