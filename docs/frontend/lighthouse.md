# Lighthouse baseline (P17.4, T17.3)

Measured 2026-12-08 on the product code of `main` `1bcb87d`, Lighthouse 13.6.0, production build.

```
pnpm lighthouse      # builds, starts next + the e2e backend, audits; reports in lighthouse-reports/ (git-ignored)
```
Local only, not in CI. Ports 3000, 3001, 8000 and 9222 must be free. Nothing fails on a score.

**How to read it.** A 2-core Codespace with Lighthouse's simulated throttling, a dev SQLite backend, and a test proxy for `/api` (no Vercel, CDN or HTTP/2). Mobile performance moved by up to 17 points between two runs, so treat single numbers as rough. INP has no lab value; TBT is shown instead. "JS KB" is all compressed script fetched while loading, which can include prefetched chunks, so it overstates "initial JS" if anything.

**Targets:** mobile Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95 (NFR‑4); LCP < 2.5 s, CLS < 0.05 (NFR‑5); initial JS < 200 KB gzip on signed-in pages (NFR‑8). SEO has no target.

## Below target (two runs, en and ar)

| Screen | Misses | Top 3 causes |
|---|---|---|
| home | mobile perf 70–75, LCP 3.6–4.0 s, CLS up to 0.10 | JS execution 1.3–1.9 s; main-thread work 2.6–3.3 s; the "Saved workflows" section shifts when it loads (the CLS) |
| new-run-describe | mobile perf 63–80, LCP 4.2–4.5 s, JS 230–232 KB | main-thread work 2.3–3.1 s; JS execution 1.7 s; 26 KiB unused JS |
| run-review | mobile perf 65–78, LCP 3.9–4.3 s, JS 208–210 KB | main-thread work 2.4–3.1 s; JS execution 1.3–1.5 s; 26 KiB unused JS |
| run-progress | mobile perf 70–79, LCP 3.9–4.2 s, JS 209–211 KB | main-thread work 2.4–3.0 s; JS execution 1.3–1.6 s; 26 KiB unused JS |
| run-results | mobile perf 66–69, LCP 4.2–4.3 s, JS 215–217 KB | main-thread work 3.0–3.7 s; JS execution 1.6–2.1 s; 25 KiB unused JS |

Also on most signed-in screens: 14 KiB of legacy JavaScript and 30–160 ms of render-blocking requests.

**Met:** sign-in on every target; accessibility, best practices and SEO are 100 on every screen; desktop performance is 95–100 with LCP ≤ 1.2 s.

**Not covered:** `testing.md` T17.3 names upload and settings among its 5 screens, and they are not audited here. P17.4's image and font work is not done (bundle budgets and cache headers: next section).

## Budgets and cache headers (2026-12-12, `main` `4c034de`)

```
pnpm build && pnpm budgets   # initial JS per page, gzip, from .next/diagnostics/route-bundle-stats.json
pnpm analyze                 # next experimental-analyze --output; writes .next/diagnostics/analyze
```

`pnpm budgets` sums the gzip size (default level, 1 KB = 1024 bytes) of each route's first-load chunks and exits 1 when a signed-in page is at or over 200 KB (NFR‑8). It is **not a CI step**: six pages are over today, and the check must not turn CI red until they are fixed. Sign-in, sign-up and the other pre-login pages are listed but not held to the budget.

| Signed-in page | JS KB (gzip) |
|---|---|
| new-run | 227.9 **over** |
| workflows/[id] | 218.9 **over** |
| settings/members | 218.6 **over** |
| runs/[id]/results | 209.8 **over** |
| runs/[id] (progress) | 201.7 **over** |
| runs/[id]/review | 200.7 **over** |
| files | 197.3 |
| settings/delete-account | 193.1 |
| home | 184.1 |
| runs, workflows, settings, settings/security, settings/data | 178.7–183.7 |

This is the `next build` number (what the browser needs for that route), not Lighthouse's "JS KB", which counts every script fetched while loading. #385 takes about 11 KB off review, progress and results; it is not on `main` yet.

**Lighthouse budgets (NFR‑4, NFR‑5, NFR‑8):** the targets were already in `pnpm lighthouse`'s report ("Below target"). The run now also adds each miss as a `budget warning` annotation of the Playwright test. It stays green; nothing fails on a score.

**Cache headers:** already right, nothing changed. `e2e/cache-headers.spec.ts` on a production build (6 passed): `/_next/static/*` is `public, max-age=31536000, immutable`; pages are never `public` or `max-age`; `/api` user data is `private, no-cache` with an ETag; the operation registry is `public, max-age=3600`.

## Scores (second run)
| Screen | Lang | Preset | Perf | A11y | Best | SEO | LCP s | CLS | TBT ms | JS KB |
|---|---|---|---|---|---|---|---|---|---|---|
| sign-in | en | mobile | 98 | 100 | 100 | 100 | 0.9 | 0.000 | 168 | 182 |
| sign-in | en | desktop | 100 | 100 | 100 | 100 | 0.3 | 0.000 | 12 | 182 |
| sign-in | ar | mobile | 95 | 100 | 100 | 100 | 1.0 | 0.000 | 259 | 182 |
| sign-in | ar | desktop | 100 | 100 | 100 | 100 | 0.3 | 0.000 | 4 | 182 |
| home | en | mobile | 70 | 100 | 100 | 100 | 4.0 | 0.091 | 624 | 193 |
| home | en | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.001 | 62 | 194 |
| home | ar | mobile | 72 | 100 | 100 | 100 | 3.9 | 0.000 | 624 | 193 |
| home | ar | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.001 | 0 | 194 |
| new-run-describe | en | mobile | 80 | 100 | 100 | 100 | 4.2 | 0.000 | 291 | 230 |
| new-run-describe | en | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.005 | 54 | 232 |
| new-run-describe | ar | mobile | 63 | 100 | 100 | 100 | 4.5 | 0.022 | 902 | 230 |
| new-run-describe | ar | desktop | 96 | 100 | 100 | 100 | 1.2 | 0.005 | 113 | 232 |
| run-review | en | mobile | 78 | 100 | 100 | 100 | 4.1 | 0.000 | 359 | 208 |
| run-review | en | desktop | 99 | 100 | 100 | 100 | 0.9 | 0.001 | 2 | 210 |
| run-review | ar | mobile | 65 | 100 | 100 | 100 | 4.3 | 0.000 | 871 | 208 |
| run-review | ar | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.001 | 19 | 210 |
| run-progress | en | mobile | 75 | 100 | 100 | 100 | 3.9 | 0.001 | 511 | 209 |
| run-progress | en | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.001 | 37 | 211 |
| run-progress | ar | mobile | 76 | 100 | 100 | 100 | 3.9 | 0.000 | 471 | 209 |
| run-progress | ar | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.001 | 1 | 211 |
| run-results | en | mobile | 69 | 100 | 100 | 100 | 4.2 | 0.006 | 665 | 215 |
| run-results | en | desktop | 99 | 100 | 100 | 100 | 1.0 | 0.009 | 21 | 217 |
| run-results | ar | mobile | 66 | 100 | 100 | 100 | 4.3 | 0.006 | 799 | 215 |
| run-results | ar | desktop | 95 | 100 | 100 | 100 | 1.1 | 0.009 | 148 | 217 |

