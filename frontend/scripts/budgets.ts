/**
 * `pnpm budgets` (NFR-8): initial JavaScript of each page, gzip, from the last `pnpm build`.
 * Fails when a signed-in page is over the budget; not a CI step yet (see docs/frontend/lighthouse.md).
 */
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/** NFR-8: initial JS for an authenticated page, in KB (1024 bytes) of gzip. */
export const BUDGET_KB = 200;

/** Pages a visitor sees before signing in; the budget does not apply to them. */
const PUBLIC_ROUTES = [
  "/_not-found",
  "/[locale]/[...rest]",
  "/[locale]/sign-in",
  "/[locale]/sign-up",
  "/[locale]/forgot-password",
  "/[locale]/reset-password",
  "/[locale]/verify-email",
  "/[locale]/mfa",
  "/[locale]/invite",
  "/[locale]/tokens-preview",
];

export interface RouteStat {
  route: string;
  firstLoadChunkPaths: string[];
}

export interface Measured {
  route: string;
  kb: number;
  signedIn: boolean;
}

/** Every route with its first-load JS, largest first. `gzipBytes` reads one chunk. */
export function measure(
  stats: RouteStat[],
  gzipBytes: (chunk: string) => number,
): Measured[] {
  return stats
    .map(({ route, firstLoadChunkPaths }) => ({
      route,
      kb:
        firstLoadChunkPaths.reduce((sum, chunk) => sum + gzipBytes(chunk), 0) /
        1024,
      signedIn: !PUBLIC_ROUTES.includes(route),
    }))
    .sort((a, b) => b.kb - a.kb);
}

export const overBudget = (rows: Measured[]) =>
  rows.filter((row) => row.signedIn && row.kb >= BUDGET_KB);

function main() {
  const stats = JSON.parse(
    readFileSync(".next/diagnostics/route-bundle-stats.json", "utf8"),
  ) as RouteStat[];
  const cache = new Map<string, number>();
  const gzipBytes = (chunk: string) => {
    if (!cache.has(chunk))
      cache.set(chunk, gzipSync(readFileSync(chunk)).length);
    return cache.get(chunk)!;
  };
  const rows = measure(stats, gzipBytes);
  for (const row of rows) {
    const flag = row.signedIn && row.kb >= BUDGET_KB ? "  OVER" : "";
    const scope = row.signedIn ? "signed in" : "public   ";
    console.log(
      `${row.kb.toFixed(1).padStart(6)} KB  ${scope}  ${row.route}${flag}`,
    );
  }
  const over = overBudget(rows);
  console.log(
    `\nBudget: ${BUDGET_KB} KB gzip per signed-in page (NFR-8). ${over.length} over.`,
  );
  process.exitCode = over.length ? 1 : 0;
}

if (process.argv[1] === import.meta.filename) main();
