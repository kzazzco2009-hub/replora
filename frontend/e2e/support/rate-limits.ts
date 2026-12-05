import { DatabaseSync } from "node:sqlite";
import { dbPath } from "./run-dir";

/** Register is limited to 3 per hour per IP; the run's own DB starts clean. */
export function clearRateLimits(): void {
  const db = new DatabaseSync(dbPath(), { timeout: 5000 });
  db.exec("DELETE FROM rate_limits");
  db.close();
}
