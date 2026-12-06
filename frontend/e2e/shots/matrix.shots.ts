import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { sharedSeed, type Seed } from "../support/flow";
import {
  closeVisited,
  viewports,
  visit,
  type Combo,
  type Theme,
} from "../support/matrix";
import type { Locale } from "../support/messages";
import { screens } from "../support/screens";

const out = path.resolve(import.meta.dirname, "../../e2e-shots");
const themes: Theme[] = ["light", "dark"];
const locales: Locale[] = ["en", "ar"];
const combos: Combo[] = (
  Object.keys(viewports) as (keyof typeof viewports)[]
).flatMap((viewport) =>
  themes.flatMap((theme) =>
    locales.map((locale) => ({ viewport, theme, locale })),
  ),
);
const name = (screen: string, c: Combo) =>
  `${screen}__${viewports[c.viewport].width}__${c.theme}__${c.locale}.png`;

/** One page that lays the screen's shots out in a grid: a row per width, a column per theme and locale. */
function sheet(screen: string) {
  const cell = (c: Combo) =>
    `<figure><img src="${name(screen, c)}" alt=""><figcaption>${c.viewport} ${c.theme} ${c.locale}</figcaption></figure>`;
  return `<!doctype html><meta charset="utf-8"><style>
body{margin:8px;font:12px sans-serif;background:#888}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px;align-items:start}
figure{margin:0}img{width:100%;display:block}</style><h3>${screen}</h3>
${(Object.keys(viewports) as (keyof typeof viewports)[])
  .map(
    (v) =>
      `<div class="row">${combos
        .filter((c) => c.viewport === v)
        .map(cell)
        .join("")}</div>`,
  )
  .join("")}`;
}

let data: Seed;
test.afterEach(closeVisited);
test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  data = await sharedSeed(browser);
});

for (const screen of screens) {
  test(`${screen.id}: ${combos.length} shots and a contact sheet`, async ({
    browser,
    page,
  }) => {
    test.setTimeout(300_000);
    mkdirSync(out, { recursive: true });
    for (const combo of combos) {
      const shot = await visit(browser, screen, combo, data);
      await shot.screenshot({
        path: path.join(out, name(screen.id, combo)),
        fullPage: true,
      });
      await shot.context().close();
    }
    const html = path.join(out, `${screen.id}__sheet.html`);
    writeFileSync(html, sheet(screen.id));
    await page.setViewportSize({ width: 1800, height: 1000 });
    await page.goto(`file://${html}`);
    await page.screenshot({
      path: path.join(out, `${screen.id}__sheet.png`),
      fullPage: true,
    });
  });
}
