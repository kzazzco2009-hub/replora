import { expect, test, type Page } from "@playwright/test";
import { sharedSeed, type Seed } from "./support/flow";
import { closeVisited, visit } from "./support/matrix";
import { screens } from "./support/screens";

/**
 * T9.7 and design.md §4 and §10 at 320 px wide, on every screen in `screens.ts`, en and ar:
 * no horizontal page scroll, no clipped text in a primary button, and a hit area of at least
 * 44 x 44 px for every visible control. A checkbox or radio is measured by its label.
 *
 * The one exception: a link inside running text, meaning an `<a>` displayed `inline` whose
 * parent also holds text of its own.
 */
interface Finding {
  check: "scroll" | "clipped" | "target";
  element: string;
}

/**
 * Findings that exist today. A listed one must still be found (so a fix turns the test red until
 * the entry is removed); anything else fails.
 */
interface KnownIssue extends Finding {
  screen: string;
  note: string;
}
const KNOWN_ISSUES: KnownIssue[] = [];

const measure = (page: Page) =>
  page.evaluate(() => {
    const controls =
      "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=combobox], [role=switch]";
    const shown = (el: Element) => {
      const box = el.getBoundingClientRect();
      // 1 px boxes are the screen-reader-only pattern (skip link, hidden inputs).
      return (
        box.width > 1 &&
        box.height > 1 &&
        getComputedStyle(el).visibility !== "hidden" &&
        !el.closest("[inert], [aria-hidden=true]")
      );
    };
    const inRunningText = (el: Element) =>
      el.tagName === "A" &&
      getComputedStyle(el).display === "inline" &&
      [...el.parentElement!.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
      );
    const describe = (el: Element) => {
      const input = el as HTMLInputElement;
      const name =
        el.getAttribute("aria-label") ??
        (el.matches("input, select, textarea")
          ? input.labels?.[0]?.textContent
          : el.textContent);
      const type = el.matches("input") ? `[type=${input.type}]` : "";
      return `${el.tagName.toLowerCase()}${type} "${(name ?? "").trim().slice(0, 40)}"`;
    };

    // A closed panel is measured open, as its user sees it. Firefox also keeps a closed one's
    // layout from before the window was resized.
    for (const panel of document.querySelectorAll("details")) panel.open = true;

    const found: { check: string; element: string; size?: string }[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > window.innerWidth) {
      found.push({
        check: "scroll",
        element: "page",
        size: `${root.scrollWidth}`,
      });
    }
    for (const el of document.querySelectorAll(
      "button.bg-petrol, a.bg-petrol, button.bg-saffron, a.bg-saffron",
    )) {
      if (!shown(el)) continue;
      const box = el.getBoundingClientRect();
      if (
        el.scrollWidth > el.clientWidth + 1 ||
        el.scrollHeight > el.clientHeight + 1 ||
        box.left < -1 ||
        box.right > window.innerWidth + 1
      ) {
        found.push({ check: "clipped", element: describe(el) });
      }
    }
    for (const el of document.querySelectorAll(controls)) {
      const toggle = el.matches("input[type=checkbox], input[type=radio]");
      const target = toggle ? ((el as HTMLInputElement).labels?.[0] ?? el) : el;
      if (!shown(target) || inRunningText(el)) continue;
      const { width, height } = target.getBoundingClientRect();
      if (Math.round(width) < 44 || Math.round(height) < 44) {
        found.push({
          check: "target",
          element: describe(el),
          size: `${Math.round(width)}x${Math.round(height)}`,
        });
      }
    }
    return found as (Finding & { size?: string })[];
  });

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

for (const screen of screens) {
  for (const locale of ["en", "ar"] as const) {
    test(`320 px: ${screen.id} ${locale}`, async ({ browser }) => {
      test.setTimeout(120_000);
      const page = await visit(
        browser,
        screen,
        { viewport: "phone", theme: "light", locale },
        data,
      );
      await page.setViewportSize({ width: 320, height: 568 });
      const found = await measure(page);
      const key = (f: Finding) => `${f.check}: ${f.element}`;
      const known = KNOWN_ISSUES.filter((k) => k.screen === screen.id).map(key);
      const report = found.map((f) => `${key(f)} ${f.size ?? ""}`).join("\n");
      expect([...new Set(found.map(key))].sort(), report).toEqual(known.sort());
    });
  }
}
