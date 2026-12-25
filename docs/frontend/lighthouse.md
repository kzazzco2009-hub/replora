# Lighthouse baseline (P17.4, T17.3)

Measured 2026-12-08 on the product code of `main` `1bcb87d`, Lighthouse 13.6.0, production build.

```
pnpm lighthouse      # builds, starts next + the e2e backend, audits; reports in lighthouse-reports/ (git-ignored)
```
In CI since 2026-12-25 (last section). Ports 3000, 3001, 8000 and 9222 must be free.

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

`pnpm budgets` sums the gzip size (default level, 1 KB = 1024 bytes) of each route's first-load chunks and exits 1 when a signed-in page is at or over 200 KB (NFR‑8). It was not a CI step then, because six pages were over; it is one since 2026-12-24 (last section). Sign-in, sign-up and the other pre-login pages are listed but not held to the budget.

| Signed-in page | JS KB (gzip) |
|---|---|
| new-run | 227.9 **over** (185.4 on 2026-12-15, see below) |
| workflows/[id] | 218.9 **over** |
| settings/members | 218.6 **over** |
| runs/[id]/results | 209.8 **over** |
| runs/[id] (progress) | 201.7 **over** |
| runs/[id]/review | 200.7 **over** |
| files | 197.3 |
| settings/delete-account | 193.1 |
| home | 184.1 |
| runs, workflows, settings, settings/security, settings/data | 178.7–183.7 |

This is the `next build` number (what the browser needs for that route), not Lighthouse's "JS KB", which counts every script fetched while loading. #385 (since merged) took about 11 KB off review, progress and results.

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

## Mobile JavaScript weight (2026-12-08)

One change: the confirm dialogs (review, cancel a run, save workflow) and the row-lineage sheet load when first opened.

Before and after are two `pnpm lighthouse` runs each, same machine, mobile preset. Medians of 4 audits (2 runs, en and ar), with the range.

| Screen | JS KB (Lighthouse) | First-load JS KB (build, gzip) | LCP s | Performance |
|---|---|---|---|---|
| new-run-describe | 230 → 231 | 220 → 221 | 3.95 (3.8–4.5) → 4.15 (3.9–4.4) | 78 (66–83) → 75 (69–82) |
| run-review | 208 → 196–197 | 198 → 186 | 4.20 (3.8–4.9) → 4.10 (3.3–4.2) | 72 (56–83) → 76 (70–90) |
| run-progress | 209 → 198 | 198 → 187 | 4.00 (3.9–4.6) → 3.90 (3.7–3.9) | 75 (63–78) → 82 (74–87) |
| run-results | 215 → 207 | 205 → 197 | 4.05 (3.9–4.2) → 3.90 (3.8–4.3) | 71 (70–72) → 76 (68–80) |

**Read the scores with care:** home, whose JavaScript did not change, ranged from 67 to 85 across these runs, so the score and LCP differences are inside the noise. The JS numbers are the real result. LCP < 2.5 s and performance ≥ 90 are still missed on all four. Describe is still over 200 KB, and results is too by Lighthouse's count.

**First-load JS** is gzip of the `firstLoadChunkPaths` that `next build` writes to `.next/diagnostics/route-bundle-stats.json` (Next 16 no longer prints it). Contributors come from `pnpm exec next experimental-analyze --output`.

### Top 10 first-load contributors before the change (gzip KB, analyzer)

| # | describe | review | progress | results |
|---|---|---|---|---|
| 1 | next 89.1 | next 89.1 | next 89.1 | next 89.1 |
| 2 | react-dom 64.0 | react-dom 64.0 | react-dom 64.0 | react-dom 64.0 |
| 3 | query-core 13.5 | query-core 13.5 | query-core 13.5 | query-core 13.5 |
| 4 | react-server-dom 7.7 | react-server-dom 7.7 | react-server-dom 7.7 | react-server-dom 7.7 |
| 5 | react-select 6.4 | ICU parser 5.4 | ICU parser 5.4 | ICU parser 5.4 |
| 6 | lucide-react 5.6 | next-intl 4.5 | lucide-react 4.9 | lucide-react 5.1 |
| 7 | ICU parser 5.4 | react 3.2 | next-intl 4.5 | next-intl 4.5 |
| 8 | next-intl 4.5 | use-intl 3.2 | react 3.2 | react 3.2 |
| 9 | react 3.2 | lucide-react 3.1 | use-intl 3.2 | use-intl 3.2 |
| 10 | use-intl 3.2 | react-remove-scroll 2.5 | react-remove-scroll 2.5 | react-collection 2.9 |

Next, React and TanStack Query are about 175 KB of every screen; the app's own components are 1–2 KB each.

### Tried or checked, not applied

- **Loading Describe's Select when a template is picked** (committed, then reverted; solved on 2026-12-15 by loading the whole Describe step, see the next section): `/new-run` first load went from 221 to 189 KB. But Tab pressed right after picking a template left the page, because the fields did not exist yet (the keyboard golden flow failed). Fetching the chunk on entering the step did not fix it. This is still the biggest saving open on any screen; it needs a loader that renders the fields at once when the code is there.
- **next-intl `messages.precompile`** (built and measured, then reverted): another 9 KB off every screen, by dropping the ICU parser. Not applied: it is an experimental flag that swaps the formatter for the whole app, and it does not support `t.raw`. Worth its own PR with a check that every message renders the same.
- **Icons one by one:** not changed. Imports are already tree-shaken (3–6 KB of lucide per screen).
- **Legacy JavaScript** (Lighthouse estimates 14 KiB): not changed. It is inside Next's framework chunk; Next's own polyfill module is 0.6 KB gzip.
- **Only the needed messages per screen:** not done. They travel in the HTML, not in the JS (about 10 KB en and 11 KB ar gzip). One provider serves every route, and components read keys across namespaces (`errors.*` by code), so splitting it is not clean.
- **Results table body, tabs:** left as they are. They are the first paint of that screen.

## `/new-run` under budget (2026-12-15)

`/new-run` first load: **228.0 → 185.4 KB** gzip (`pnpm build && pnpm budgets`, `main` `2217f2ec`). The Describe step (`describe-step.tsx`: the Select, the draft screens, AI prompt) is no longer in the page's first load: `components/features/describe/lazy-describe.tsx` imports it on demand. The wizard starts the fetch as soon as there is one ready file, and when the code is already there the step renders in the first frame, so there is no skeleton and a Tab right after "Next" finds the fields (the failure that reverted the first attempt). Without a file, or on a slow link, a skeleton shows until the code arrives.

Other signed-in pages over budget, unchanged and not touched: workflows/[id] 220.0, settings/members 219.7, runs/[id] 205.3, review 203.8, results 202.7. `messages.precompile` (9 KB) was not applied: the page is under budget without it.

## Every signed-in page under budget (2026-12-24)

`pnpm build && pnpm budgets`, before (`main` `dab1f737`) and after, same machine:

| Page | Before KB | After KB | What now loads later |
|---|---|---|---|
| workflows/[id] | 220.1 | 184.6 | the "Run again" form and the delete dialog, when opened |
| settings/members | 219.8 | 186.7 | the role Select, only for people who can manage; both dialogs, when opened |
| runs/[id] (progress) | 205.7 | 189.6 | the step's side panel, when opened |
| runs/[id]/review | 204.1 | 188.6 | the step's side panel, when opened |
| runs/[id]/results | 202.8 | 188.0 | the save dialog and the row's detail, when opened; the preview table, with the list of files |

- **What this does and does not save:** the dialogs and panels are not downloaded until someone opens them. The members Select (for owners and admins) and the results table are still downloaded, but after the page's first load.
- **The results table** was left alone on 2026-12-08 because it is the screen's first paint. It still only shows after two API replies, so its code is now fetched next to the second one.
- **The save dialog and its form load as one piece**, so the name field is there to take the focus.
- `pnpm budgets` is now a **CI step** after the build: a page at or over 200 KB fails the frontend job. The largest page is files, 197.2 KB.
- Lighthouse was not run again, so this says nothing about LCP or the scores.

## Every target met, and enforced (2026-12-25, #532 `8c5a7df8`)

Lighthouse in CI (run 51807167035), median of 3, each run in a new browser with a cold cache:

| | Before (run 51681726776) | After |
|---|---|---|
| Phone LCP | 3.2–3.9 s on 12 of 16 pages | 0.8–0.9 s on all 16 |
| Phone performance | from 86 | 99–100 |
| CLS | up to 0.069 | up to 0.009 |

- **Why it was slow:** the largest text waited for the scripts and then for an API reply. The pages now read that data on the server, so the text is in the first HTML.
- **That was not enough on its own.** A `loading.tsx` around a page made React send the text hidden behind the skeleton, until a script revealed it, so LCP was either 0.8 s or 3.3 s from one run to the next. The pages the server reads have no `loading.tsx`. `server-content.spec.ts` opens them with scripts off and needs the text to be visible.
- **The check fooled us once.** The first enforcing run (51793420272) failed on four English pages, and Playwright's retry then passed on the warm cache of the same browser profile ("JS KB" 0). The audit has no retries now.
- **What "median" means.** Run 51813916033 on `6225e14f` failed: describe, English, phone, LCP 3.0 s. That run's largest text was on screen 10 ms after its first text (0.23 s, unthrottled); the simulated phone then counts every script before it. The same page with really slowed network and CPU (`throttlingMethod: "devtools"`, on a developer's PC) gave 1.1 to 1.8 s in 10 runs. The audit had used Lighthouse's `computeMedianRun`, which picks a run by first paint and time to interactive and ignores LCP, so one odd run could count as the median. Now each number is the median of the runs, every run's LCP is printed, and the targets are unchanged. The failed job kept only the picked run, so its other two are not known.
- **The job fails below a target** (NFR‑4, NFR‑5). It runs weekly, by hand, and when the audit changes. NFR‑8 is held by `pnpm budgets` on every PR; the "JS KB" column also counts scripts fetched after the first load.
