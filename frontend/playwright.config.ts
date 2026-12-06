import path from "node:path";
import { defineConfig } from "@playwright/test";
import {
  apiLogPath,
  authStatePath,
  backendDir,
  backendEnv,
} from "./e2e/support/run-dir";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:3000",
    locale: "en-US",
    trace: "on-first-retry",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testMatch: /.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { browserName: "chromium", storageState: authStatePath() },
    },
  ],
  webServer: [
    {
      // Migrates, then runs the worker and the API (logged for the mailer links).
      command: `uv run python -m app.dev > "${apiLogPath()}" 2>&1`,
      cwd: backendDir,
      env: backendEnv(),
      url: "http://localhost:8000/api/v1/health",
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: "pnpm dev",
      env: { BACKEND_ORIGIN: "http://localhost:8000" },
      url: "http://localhost:3000/en/sign-in",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
