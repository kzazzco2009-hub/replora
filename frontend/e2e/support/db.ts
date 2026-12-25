import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { backendDir, backendEnv, dbPath } from "./run-dir";

const RUN_SQL = `
import os, sys
from sqlalchemy import text
from app.db.engine import make_engine
with make_engine(os.environ["DATABASE_URL"]).begin() as connection:
    connection.execute(text(sys.argv[1]))
`;

/** Runs one statement on the run's database: its SQLite file, or `E2E_DATABASE_URL` through the backend's driver. */
export function runSql(sql: string): void {
  if (process.env.E2E_DATABASE_URL) {
    execFileSync("uv", ["run", "python", "-c", RUN_SQL, sql], {
      cwd: backendDir,
      env: { ...process.env, ...backendEnv() },
      stdio: "pipe",
    });
    return;
  }
  const db = new DatabaseSync(dbPath(), { timeout: 5000 });
  db.exec(sql);
  db.close();
}
