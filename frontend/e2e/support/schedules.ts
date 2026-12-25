import { DatabaseSync } from "node:sqlite";
import { dbPath } from "./run-dir";

/** Makes every schedule due now; the worker looks once a minute. */
export function makeSchedulesDue(): void {
  const db = new DatabaseSync(dbPath(), { timeout: 5000 });
  db.exec("UPDATE schedules SET next_run_at = '2026-01-01 03:00:00.000000'");
  db.close();
}
