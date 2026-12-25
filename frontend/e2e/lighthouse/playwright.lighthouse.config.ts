import path from "node:path";
import { defineConfig } from "@playwright/test";
import base, { legalEnv } from "../../playwright.config";
import { authStatePath } from "../support/run-dir";

const [backend] = [base.webServer].flat();

/** `pnpm lighthouse`: a production build audited against the e2e backend. Local only. */
export default defineConfig({
  ...base,
  // A retry would reuse the browser profiles: a warm cache passes what a first visit misses.
  retries: 0,
  testDir: path.resolve(import.meta.dirname, ".."),
  webServer: [
    backend!,
    {
      command: "pnpm build && node e2e/lighthouse/serve.mjs",
      cwd: path.resolve(import.meta.dirname, "../.."),
      env: { BACKEND_ORIGIN: "http://localhost:8000", ...legalEnv },
      url: "http://localhost:3000/en/sign-in",
      reuseExistingServer: false,
      timeout: 600_000,
    },
  ],
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "lighthouse",
      testMatch: /.*\.lh\.ts/,
      dependencies: ["setup"],
      use: { browserName: "chromium", storageState: authStatePath() },
    },
  ],
});
