import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect, test, type Cookie } from "@playwright/test";
import lighthouse, { desktopConfig } from "lighthouse";
import { computeMedianRun } from "lighthouse/core/lib/median-run.js";
import { sharedSeed } from "../support/flow";
import { authStatePath, runDir } from "../support/run-dir";
import { misses, summary, type Row } from "./report";

const out = path.resolve(import.meta.dirname, "../../lighthouse-reports");
const origin = "http://localhost:3000";
const debugPort = 9222;
/** CI splits the audit over jobs: `LH_LOCALE` and `LH_PRESET` pick a part, `LH_RUNS` repeats it. */
const locales = process.env.LH_LOCALE?.split(",") ?? ["en", "ar"];
const presets = (process.env.LH_PRESET?.split(",") ?? [
  "mobile",
  "desktop",
]) as Row["preset"][];
const runs = Number(process.env.LH_RUNS ?? 1);

/** One audit in a new browser profile, so every page loads with a cold cache. */
async function audit(
  url: string,
  preset: Row["preset"],
  cookies: Cookie[],
  profile: string,
) {
  const context = await chromium.launchPersistentContext(profile, {
    args: [`--remote-debugging-port=${debugPort}`],
  });
  await context.addCookies(cookies);
  const result = await lighthouse(
    url,
    // Storage reset would sign the user out.
    { port: debugPort, output: "html", disableStorageReset: true },
    preset === "desktop" ? desktopConfig : undefined,
  );
  await context.close();
  return result!;
}

test("audit the key screens", async ({ browser, page }) => {
  test.setTimeout(1_800_000);
  const seed = await sharedSeed(browser);
  const me = await (await page.request.get("/api/v1/auth/me")).json();
  const files = (await (
    await page.request.get(`/api/v1/workspaces/${me.memberships[0].id}/files`)
  ).json()) as { items: { id: string; display_name: string }[] };
  const sample = ["orders.csv", "payments.csv"]
    .map((name) => files.items.find((f) => f.display_name === name)!.id)
    .join(",");
  const screens = [
    { id: "sign-in", path: "/sign-in", signedIn: false },
    { id: "home", path: "" },
    { id: "new-run-upload", path: "/new-run" },
    // The sample-files link opens the wizard on Describe, so it has a URL to audit.
    { id: "new-run-describe", path: `/new-run?sampleFileIds=${sample}` },
    { id: "run-review", path: `/runs/${seed.review}/review` },
    { id: "run-progress", path: `/runs/${seed.finished}` },
    { id: "run-results", path: `/runs/${seed.finished}/results` },
    { id: "settings", path: "/settings" },
  ];
  const { cookies } = JSON.parse(readFileSync(authStatePath(), "utf8")) as {
    cookies: Cookie[];
  };

  mkdirSync(out, { recursive: true });
  const rows: Row[] = [];
  for (const screen of screens) {
    for (const locale of locales) {
      for (const preset of presets) {
        const url = `${origin}/${locale}${screen.path}`;
        const results = [];
        for (let run = 0; run < runs; run++) {
          const result = await audit(
            url,
            preset,
            screen.signedIn === false ? [] : cookies,
            path.join(runDir(), `lighthouse-${rows.length}-${run}`),
          );
          expect(result.lhr.runtimeError).toBeUndefined();
          // A redirect would audit another page, usually sign-in.
          expect(new URL(result.lhr.finalDisplayedUrl).pathname).toBe(
            new URL(url).pathname,
          );
          results.push(result);
        }
        const lhr = computeMedianRun(results.map((result) => result.lhr));
        const { report } = results.find((result) => result.lhr === lhr)!;
        writeFileSync(
          path.join(out, `${screen.id}-${locale}-${preset}.html`),
          report as string,
        );
        rows.push({ screen: screen.id, locale, preset, lhr });
        writeFileSync(path.join(out, "summary.md"), summary(rows));
      }
    }
  }
  // Warn only for now: the budgets are in the report, and the run stays green.
  for (const row of rows.filter((r) => misses(r).length)) {
    test.info().annotations.push({
      type: "budget warning",
      description: `${row.screen} ${row.locale} ${row.preset}: ${misses(row).join(", ")}`,
    });
  }
  console.log(summary(rows));
});
