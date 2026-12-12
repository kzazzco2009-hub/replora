import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";
import { authStatePath } from "../support/run-dir";

/** `pnpm e2e:shots`: the screenshot matrix, kept out of the default `pnpm test:e2e` run. */
export default defineConfig({
  ...base,
  testDir: path.resolve(import.meta.dirname, ".."),
  timeout: 600_000,
  // The first visit of a route compiles it in `next dev`.
  expect: { timeout: 30_000 },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "shots",
      testMatch: /.*\.shots\.ts/,
      dependencies: ["setup"],
      use: { browserName: "chromium", storageState: authStatePath() },
    },
  ],
});
