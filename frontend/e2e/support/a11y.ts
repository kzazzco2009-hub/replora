import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import type * as Axe from "axe-core";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

export interface Violation {
  rule: string;
  impact: string;
  nodes: string[];
}

/** A button fading from disabled to enabled has a lower contrast for a moment; endless animations are left alone. */
const transitionsDone = (page: Page) =>
  page.evaluate(async () => {
    const fades = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(fades.map((a) => a.finished));
  });

/**
 * axe-core (already pinned in package.json), injected into the page: serious and critical violations only.
 * Playwright's Firefox crashes when axe checks the label of a file input, so Firefox leaves it out;
 * Chromium and WebKit check it.
 */
export async function violations(page: Page): Promise<Violation[]> {
  await transitionsDone(page);
  await page.addScriptTag({ path: axePath });
  const firefox = page.context().browser()?.browserType().name() === "firefox";
  const exclude = firefox ? ['input[type="file"]'] : [];
  return page.evaluate(
    async ({ values, exclude }) => {
      const axe = (window as unknown as { axe: typeof Axe }).axe;
      const result = await axe.run(
        { include: ["html"], exclude },
        {
          runOnly: { type: "tag", values },
        },
      );
      return result.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => ({
          rule: v.id,
          impact: v.impact ?? "",
          nodes: v.nodes.map((n) => n.target.join(" ")),
        }));
    },
    { values: tags, exclude },
  );
}

/** Null when the focused element shows a `:focus-visible` outline or ring; else its tag and role (or "nothing has focus"). */
export function missingFocusIndicator(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "nothing has focus";
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0;
    const shown =
      el.matches(":focus-visible") && (outline || s.boxShadow !== "none");
    const role = el.getAttribute("role");
    return shown
      ? null
      : `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ""}`;
  });
}
