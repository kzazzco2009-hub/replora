import { runSql } from "./db";

/** Register is limited to 3 per hour per IP; the run's own DB starts clean. */
export function clearRateLimits(): void {
  runSql("DELETE FROM rate_limits");
}
