import path from "node:path";
import { defineConfig } from "@playwright/test";
import {
  apiLogPath,
  authStatePath,
  backendDir,
  backendEnv,
} from "./e2e/support/run-dir";

/** Fake operator facts: a production build stops without them (docs/frontend/legal-content.md). */
export const legalEnv = {
  LEGAL_OPERATOR_NAME: "Example Operator",
  LEGAL_OPERATOR_COUNTRY: "Exampleland",
  LEGAL_CONTACT_EMAIL: "legal@example.invalid",
};

/** `E2E_PRODUCTION=1` tests a production build instead of `next dev`. */
const production = Boolean(process.env.E2E_PRODUCTION);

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
      command: production
        ? "pnpm build && node e2e/support/prod-server.ts"
        : "pnpm dev",
      cwd: import.meta.dirname,
      env: { BACKEND_ORIGIN: "http://localhost:8000", ...legalEnv },
      url: "http://localhost:3000/en/sign-in",
      reuseExistingServer: false,
      timeout: production ? 300_000 : 120_000,
    },
  ],
});
