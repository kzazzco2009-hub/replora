import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * One temp folder per `playwright test` run. The config creates it first and
 * the workers inherit it through the environment, so every process agrees.
 */
export function runDir(): string {
  process.env.E2E_RUN_DIR ??= mkdtempSync(path.join(tmpdir(), "replora-e2e-"));
  return process.env.E2E_RUN_DIR;
}

export const dbPath = () => path.join(runDir(), "replora.db");
export const apiLogPath = () => path.join(runDir(), "api.log");
export const authStatePath = () => path.join(runDir(), "user.json");

export const backendDir = path.resolve(import.meta.dirname, "../../../backend");

const posix = (file: string) => file.replaceAll("\\", "/");

/** The backend's env: a fresh SQLite DB and data folder for every run, unless `E2E_DATABASE_URL` is set. */
export const backendEnv = () => ({
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? `sqlite:///${posix(dbPath())}`,
  DATA_DIR: posix(path.join(runDir(), "data")),
});
