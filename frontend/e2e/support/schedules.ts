import { runSql } from "./db";

/** Makes every schedule due now; the worker looks once a minute. */
export function makeSchedulesDue(): void {
  runSql("UPDATE schedules SET next_run_at = '2026-01-01 03:00:00.000000'");
}
