import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import {
  apiLogPath,
  authStatePath,
  dbPath,
  runDir,
} from "./e2e/support/run-dir";

const backend = path.resolve(import.meta.dirname, "../backend");
const posix = (file: string) => file.replaceAll("\\", "/");

const firstLoad = !process.env.E2E_RUN_DIR;
const dir = runDir();
const backendEnv = {
  DATABASE_URL: `sqlite:///${posix(dbPath())}`,
  DATA_DIR: posix(path.join(dir, "data")),
};

/** A fresh SQLite DB for every run, migrated once (workers reload this file). */
function migrate(): void {
  if (!existsSync(backend))
    throw new Error(`e2e: backend folder not found: ${backend}`);
  try {
    execFileSync("uv", ["run", "alembic", "upgrade", "head"], {
      cwd: backend,
      env: { ...process.env, ...backendEnv },
      stdio: "pipe",
    });
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    throw new Error(
      missing
        ? "e2e: `uv` is not on PATH. Install it: https://docs.astral.sh/uv/"
        : `e2e: backend migration failed:\n${String(error)}`,
    );
  }
}
if (firstLoad) migrate();

const server = (command: string, log: string, url?: string) => ({
  command: `${command} > "${log}" 2>&1`,
  cwd: backend,
  env: backendEnv,
  url,
  reuseExistingServer: false,
  timeout: 120_000,
});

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
    server(
      "uv run uvicorn app.main:create_app --factory --port 8000",
      apiLogPath(),
      "http://localhost:8000/api/v1/health",
    ),
    server("uv run python -m app.worker", path.join(dir, "worker.log")),
    {
      command: "pnpm dev",
      env: { BACKEND_ORIGIN: "http://localhost:8000" },
      url: "http://localhost:3000/en/sign-in",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
