import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
import { authStatePath } from "../support/run-dir";

/**
 * `pnpm e2e:visual`: the committed screenshot baselines (T11.6), kept out of the default
 * `pnpm test:e2e` run because fonts and rendering differ between machines.
 */
export default defineConfig({
  ...base,
  testDir: path.resolve(import.meta.dirname, ".."),
  snapshotPathTemplate: "{testDir}/visual/baselines/{platform}/{arg}{ext}",
  // The first visit of a route compiles it in `next dev`.
  expect: {
    timeout: 30_000,
    // Anti-aliasing noise only: a moved or recoloured element changes far more pixels.
    toHaveScreenshot: { maxDiffPixelRatio: 0.001 },
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "visual",
      testMatch: /.*\.visual\.ts/,
      dependencies: ["setup"],
      use: { browserName: "chromium", storageState: authStatePath() },
    },
  ],
});
