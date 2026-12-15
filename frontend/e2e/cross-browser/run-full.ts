/**
 * `pnpm e2e:browsers:full`: the whole suite in Chromium, Firefox and WebKit (T17.7).
 *
 * One `playwright test` per browser and shard. Each run gets its own folder, database and
 * sign-in, and stays well inside the 15-minute access token: the suite shares one saved
 * refresh token, so a longer run would rotate it once and revoke it on the next reuse (S-24).
 * `node e2e/cross-browser/run-full.ts [browser...]` runs only the browsers named.
 */
import { spawnSync } from "node:child_process";

const SHARDS = 3;
const browsers = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["chromium", "firefox", "webkit"];

const failed: string[] = [];
for (const browser of browsers) {
  for (let shard = 1; shard <= SHARDS; shard++) {
    const name = `${browser} ${shard}/${SHARDS}`;
    console.log(`\n=== ${name}`);
    const run = spawnSync(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "-c",
        "e2e/cross-browser/playwright.full.config.ts",
        `--project=${browser}`,
        `--shard=${shard}/${SHARDS}`,
        "--reporter=line",
      ],
      {
        stdio: "inherit",
        shell: true,
        env: { ...process.env, E2E_RUN_DIR: undefined },
      },
    );
    if (run.status !== 0) failed.push(name);
  }
}
console.log(
  failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll shards passed.",
);
process.exit(failed.length ? 1 : 0);
