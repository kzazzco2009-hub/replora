# Replora Frontend — Session Log

**Read this file first at the start of every frontend session.** Then continue from "Next step".
Append a new entry per session (newest first). Record what was done, the commands run, the results and the decisions.

---

## Current status
| Item | Value |
|---|---|
| Current phase | Phase 0, frontend half (F0), done. P9.1-P9.3 done. P9.4 in progress (PR A #46, PR B #47). P0.5 is all contract sections stubbed on the backend side, waiting for merges. |
| Last gate passed | Planning approved. G0 agreement confirmed by both sides in issue #1. The formal G0 gate (end of Phase 0) is still open. |
| Next step | P9.3 done (#30, #37, #38 merged). Next: P9.4 app shell. |
| Blockers | none |

## Recorded versions (P0.1)
| Item | Version |
|---|---|
| Node | 26.13.1 (`.nvmrc`, `engines`) |
| pnpm | 12.23.0 (root `packageManager`) |
| TypeScript | 6.0.3 (typescript-eslint 8.x supports `<6.1.0`; revisit TS 7 later) |
| next | 16.4.6 |
| react | 19.3.1 |
| tailwindcss | 4.3.5 |
| next-intl | 4.16.1 |
| @tanstack/react-query | 5.108.4 |
| vitest | 5.1.1 |
| @playwright/test | 1.65.1 |
| msw | 3.0.7 |
| eslint | 10.15.0 |
| gitleaks / pre-commit | 8.30.1 / 4.7.0 |

Vitest against TypeScript 6.0.3 is verified when F0 first runs `pnpm test`.

---

## Session 1 — 2026-11-24
Done:
- Agreed the G0 terms and versions with the backend developer in issue #1 (TypeScript 6.0.3, Node 26.13.1, pnpm 12.23.0).
- Approved PR #2 (repo skeleton and docs) and accepted `6ce85a8`. PR #2 and PR #3 are merged. `main` is at `47d2863`.
- Merged `origin/main` into `frontend/setup` (`8b88af0`) and pushed. This branch will be deleted.
- Codespace aligned. Evidence (commands and results):
  - `node --version` gave v26.13.1 (`nvm install 26.13.1`, set as default).
  - `pnpm --version` gave 12.23.0 (`npm install -g pnpm@12.23.0`).
  - `gitleaks version` gave 8.30.1 (official release, checksum OK).
  - `pre-commit --version` gave pre-commit 4.7.0.
- Wrote `frontend/CLAUDE.md` (frontend-only rules, no conflict with the root file).
- Note: running `pnpm` in the repo created an untracked root `pnpm-lock.yaml` (only `packageManagerDependencies`). Not committed here. It is regenerated and committed in F0.

Decisions:
- Work from `docs/` only. `Frontend_Planning/` is frozen. The frontend plan is `docs/frontend/plan.md`.
- Add files by name, never `git add .`.

---

## Session 2 — 2026-11-24
P0.4 (frontend skeleton), staged, in progress.
Done:
- PR #5 merged (`a297561`). Branched `feat/p0.4-frontend-skeleton` from `origin/main`. `docs/frontend-claude-and-log` untouched.
- Compatibility check (`pnpm view`, before installing):
  - `eslint-config-next@16.4.6` peers `eslint >=9.0.0`, `typescript >=3.3.1` — both satisfied.
  - It depends on `typescript-eslint: "^8.56.0"`, which resolves to `8.74.0`; that version's peer is `typescript: ">=4.8.4 <6.1.0"`, so TS 6.0.3 is supported (confirms the `<6.1.0` note above — the exact pin 8.56.0 would *not* have supported it, but the caret range resolves past it).
  - 3 of the 4 ESLint plugins `eslint-config-next` pulls (`eslint-plugin-react@7.37.5`, `eslint-plugin-import@2.32.0`, `eslint-plugin-jsx-a11y@6.10.2`) cap their peer range at ESLint `^9`, not `^10` — confirmed unmet-peer **warnings** after install (`pnpm peers check`). This is a known, documented Next.js gap (their docs note ESLint 10 peers aren't listed yet on some plugins), not a hard error; install and resolution succeed.
  - `@testing-library/react`, `vitest`, `@vitejs/plugin-react` needed extra explicit deps not in the first draft: `@types/react-dom`, `@testing-library/dom`, `vite` (peer of both vitest and the Vite React plugin, not a transitive dependency).
- Installed (`pnpm add --save-exact`, resolved versions below). No pending build-script approvals (`pnpm approve-builds` → "no packages awaiting approval").

Resolved versions (P0.4 install):
| Package | Version |
|---|---|
| next | 16.4.6 |
| react / react-dom | 19.3.1 |
| typescript | 6.0.3 (7.0.2 available, staying pinned) |
| eslint | 10.15.0 |
| eslint-config-next | 16.4.6 |
| tailwindcss | 4.3.5 |
| @tailwindcss/postcss | 4.3.5 |
| postcss | 8.5.33 |
| vitest | 5.1.1 |
| vite | 8.3.8 |
| @vitejs/plugin-react | 6.3.0 |
| @testing-library/react | 16.3.3 |
| @testing-library/dom | 10.4.2 |
| jsdom | 31.0.1 |
| @types/node | 26.6.6 |
| @types/react | 19.3.0 |
| @types/react-dom | 19.3.0 |

- Created the skeleton: `tsconfig.json`, `next.config.ts`, `postcss.config.mjs` (Tailwind v4 CSS-first), `eslint.config.mjs` (flat config — `eslint-config-next@16.4.6`'s default export is already a flat-config array, no `FlatCompat` needed), `src/app/{layout,page}.tsx` + `globals.css` (one page, no `[locale]` routing yet — out of P0.4 scope), `vitest.config.ts`, `tests/unit/home.test.tsx` (T0.2, no `jest-dom` — uses `toBeDefined()` since that package wasn't in the approved install list).
- Ran locally, all green: `pnpm typecheck` (tsc --noEmit), `pnpm lint` (eslint ., 0 errors despite the 3 peer warnings above), `pnpm test` (vitest, 1/1 passed — T0.2), `pnpm build` (next build / Turbopack, static page generated).
- `next build` auto-adjusted `tsconfig.json`: `jsx` → `react-jsx` (Next requires the automatic JSX runtime) and added `.next/dev/types/**/*.ts` to `include`. Expected Next.js behavior, left as-is.

- T0.3: added a deliberate `react-hooks/rules-of-hooks` violation to `src/app/page.tsx` (calling `useState` at module top level). `pnpm lint` failed as expected (`exit code 1`, 1 error). Reverted the file; `pnpm lint` passed again (`exit code 0`), confirmed clean. Done locally with the exact command CI runs (`pnpm -C frontend run lint`). The CI-level proof followed later in this same session once pushed — see below (failed run `45491885639`, green run `45492118286`).

- Replaced "owner" with "Developer B" in `frontend/CLAUDE.md` (4 occurrences).
- `gitleaks git .`: no leaks found. Committed by name (`80aafbd`), pushed `feat/p0.4-frontend-skeleton`, opened PR #9.

Next step: wait for CI on PR #9, then review/merge with the backend developer. After merge: P0.6 (pre-commit), P0.7 gap (add `pnpm build` to ci.yml — separate shared-file PR), P0.5 once `contracts/openapi.json` exists.

PR #9 follow-up: ticked `[x] P0.1` and `[x] P0.4` in `docs/frontend/plan.md` §F0 (both verified above — versions recorded, skeleton built and tested). No other checklist item touched. Commit `3525107`.

T0.3 in real CI: pushed the deliberate `react-hooks/rules-of-hooks` violation (commit `0e592cc`) — the `Frontend` job failed exactly at `pnpm -C frontend run lint`:
> React Hook "useState" cannot be called at the top level. React Hooks must be called in a React function component or a custom React Hook function (frontend/src/app/page.tsx#4)
Failed run: https://github.com/kzazzco2009-hub/replora/actions/runs/45491885639
Reverted with `git revert` (no force-push), commit `4b1da81`. `Frontend` job green again.
Green run: https://github.com/kzazzco2009-hub/replora/actions/runs/45492118286

---

## Session 3 — 2026-11-25
P0.5 (`pnpm gen:api`), staged, in progress.

Done:
- Branched `feat/p0.5-gen-api` from `main` at `c4ea4a9` (confirms PR #8 merged: `contracts/openapi.json` has `/api/v1/auth/login`).
- Version check before installing: `pnpm view openapi-typescript` → latest `7.13.0`, `peerDependencies: { typescript: "^5.x" }`, no `engines` field. Our pinned TypeScript `6.0.3` does not satisfy `^5.x` — same kind of unmet-peer gap already seen with `eslint-config-next`'s plugins in P0.4. No `.npmrc` strict-peer setting in the repo, so this is a warning, not an install failure. No pinned versions changed.
- Installed `openapi-typescript@7.13.0` exact (devDependency only; no `openapi-fetch` — that's P9.6). `pnpm peers check` confirmed the predicted `unmet peer typescript` warning (wanted `^5.x`, installed `6.0.3`), plus the pre-existing ESLint peer warnings. No new dependency added for the type test — Vitest's built-in `expectTypeOf` was used.
- Added script `"gen:api": "openapi-typescript ../contracts/openapi.json -o src/lib/api/schema.d.ts"`. Ran it: generated `frontend/src/lib/api/schema.d.ts` (2142 lines, 67,223 bytes), committed. The tool's own banner ("auto-generated... do not make direct changes") serves as the "generated, do not edit" header.
- `eslint.config.mjs`: added `{ ignores: ["src/lib/api/schema.d.ts"] }` ahead of the Next config array. No prettier exists anywhere in this repo (checked), so there is nothing to add a prettier-ignore to.
- Added the contract type check `tests/unit/api-schema.test.ts` (Vitest `expectTypeOf`, no network): proves `paths["/api/v1/auth/login"]["post"]` and `paths["/api/v1/health"]["get"]` exist, and that a `501` response on `/api/v1/auth/login` has a typed `application/problem+json` body.
- Evidence (commands and results):
  - `pnpm typecheck` → clean, no errors.
  - `pnpm lint` → 0 errors, 0 warnings (fixed an incidental `import/no-anonymous-default-export` warning by naming the config array before exporting it).
  - `pnpm test` → 3/3 passed (1 existing `home.test.tsx` + 2 new in `api-schema.test.ts`).
  - `pnpm build` → compiled successfully, 3 static routes generated (Turbopack).
  - Determinism: staged `schema.d.ts`, ran `pnpm gen:api` a second time — identical SHA-256 (`61b025a7...`), `git diff` on the file showed 0 lines.

Next step: gitleaks, commit, push, open the PR (template-filled, SHA + test results + security/contract impact). Do **not** tick P0.5 in `docs/frontend/plan.md` until the PR is merged — `schema.d.ts` will need regenerating once #10/#11/#12 land.

---

## Session 4 — 2026-11-25
Docs-only: tick P0.5 and P0.7 in `plan.md` now that their PRs are merged; fix the stale T0.3 note above.

Merged since Session 3 (confirmed via `gh pr view` against `main`):
- PR #13, "`pnpm gen:api` generates TS types from `contracts/openapi.json` (P0.5)" — PR head `7955d6f`, merged as `14fd30b`.
- PR #17, "ci(frontend): contract types drift check + production build" — merge commit `73ef4b162cbb99c7e8d4d70b861e80fb67873f33`.
- PR #14, "pre-commit hooks (P0.6 backend part, T0.5)" — merge commit `dbe95655b60ff3adf26f43bcdac4c5ad9e111a58`.
- PR #15, "Frontend follow-ups from PR #9 review" — merge commit `75b8279a860875ee5d17d155bec9878c97705d2f` (current `main` tip).

P0.5: ticked `[x]`. `schema.d.ts` generation (`pnpm gen:api`) and the Vitest contract-type test landed in #13; verified still current on `main` at `75b8279`.

P0.7: ticked `[x]`. Read `.github/workflows/ci.yml` on `main` (added in #17): the `frontend` job runs, in order, the contract types drift check (`pnpm -C frontend run gen:api` + `git diff --exit-code` on `schema.d.ts`), `pnpm -C frontend run lint`, `pnpm -C frontend run typecheck`, `pnpm -C frontend run test`, `pnpm -C frontend run build`, and `pnpm audit --audit-level=high` — all six items P0.7 asks for are present.

CI result on `main` at the current tip (`75b8279`): run `45587321752` (triggered by the #15 merge push) is green — `Detect project parts`, `Secret scan (gitleaks)`, `Backend (lint, test, audit)`, and `Frontend (lint, typecheck, test, audit)` all passed, including the schema drift check inside the frontend job. (The two runs triggered moments earlier by the #17 and #14 merges, `45587291208` and `45587260124`, were cancelled by the `ci-${{ github.ref }}` concurrency group, superseded by this one — expected behavior, not a failure.)

T0.3 cross-reference: already logged above (Session 2) with both run links; this session only corrected the trailing "not done yet" clause that had gone stale once the CI-level proof landed later in that same session.

Decisions recorded this session (not yet in `docs/decisions.md` — owner's call to log there):
- Auto mode is allowed for Claude Code sessions on this track, with mandatory stops at the end of each stage and before every commit, push, PR, or merge.
- Commit message footer is `Co-Authored-By` only — the earlier `Claude-Session` trailer is dropped.
- Khaled agreed that any of his PRs changing `contracts/openapi.json` will also regenerate and commit **only** `frontend/src/lib/api/schema.d.ts` (no other generated or unrelated files) in the same PR.
- Khaled proposed, and it was accepted, 11 `problem_codes` for §2 (auth) plus `register` returning `202` in every case (to avoid leaking whether an email is already registered); lands in Khaled's PR after #16.

Next step: open the PR for this doc update (no code, no contract, no security impact), then resume §2 contract follow-ups per the decision above.

---

## Session 5 — 2026-11-25
Docs-only: tick P0.6, P0.9, P0.11, P9.1 in `plan.md` (PRs merged to `main`, confirmed via `git log origin/main`), and log #19, #20, #21, #23.

- PR #19, "chore(frontend): prettier + typecheck pre-commit hooks (P0.6)" — merge commit `6651bebaaa3652197245b7c9583e704da025cbcb`. Adds Prettier (`format:check` script) and wires `prettier`/`typecheck` hooks into the shared `.pre-commit-config.yaml`, plus a CI step. Frontend half of P0.6 (backend half in #14).
- PR #20, "feat(frontend): dev /api rewrite + global error boundary (P0.9, P0.11)" — merge commit `c19af0961f8f0b7eccea8e9fea9937304f9b1d35`. Dev-only `/api/:path*` rewrite to `BACKEND_ORIGIN` (default `http://localhost:8000`) in `next.config.ts`, documented in a new `frontend/README.md`; global error boundary (`src/app/error.tsx`, `global-error.tsx`, `ErrorView`) shows only the opaque `correlation_id`/`digest`, never raw `problem.detail`.
- PR #21, "feat(frontend): design tokens from design.md §3 as CSS variables (P9.1)" — merge commit `e4fe0631718b2ccdacd905f10b83b5817e24fc54`. Color/radius/motion/type-scale/line-height tokens in `tokens.css`, `@theme inline` mapping to Tailwind utilities, `prefers-reduced-motion` override, T11.3 contrast tests (18/18 pairs pass both themes).
- PR #23, "feat(frontend): dev-only /tokens-preview page (P9.1 follow-up)" — merge commit `17e7bbf9d70573cb8f0562243f2b0d5301f9d0b7`. Dev-only `/tokens-preview` reference page (404s in production); also fixes `--radius-control`/`--radius-panel`/`--radius-dialog`/`--radius-chip` having been declared in plain `:root` instead of `@theme`, so Tailwind never generated `rounded-control`/`rounded-panel`/`rounded-chip`.

---

## Session 6 — 2026-11-25
P9.2 (theme switching), implemented and PR opened (not merged).

Done:
- Added `next-themes@0.4.6` (pinned exact; peer deps cover React 19.3.1). `ThemeProvider` wraps the app with `attribute="data-theme"`, `defaultTheme="system"`, `enableSystem`. `ThemeToggle` (Light/Dark/System, on Home for now, pending P9.4) guards its active-option display with a `useSyncExternalStore` mounted flag to avoid a hydration mismatch.
- Cookie strategy: `ThemeCookieSync` mirrors an **explicit** light/dark pick into a `theme` cookie; "system" clears it instead of caching it (a stale cookie could disagree with a later OS-preference change). `layout.tsx` reads the cookie server-side and sets `data-theme` on `<html>` directly when present.
- No-flash fix: `tokens.css` gained `@media (prefers-color-scheme: dark) { :root:not([data-theme]) {...} }`, a token-for-token copy of `[data-theme="dark"]`, so a first-ever visit (no cookie) resolves live from the OS preference in pure CSS before any JS runs. A new parity test (`tests/unit/tokens-parity.test.ts`) checks every token matches `[data-theme="dark"]`, so next-themes attaching the attribute afterwards never changes a painted color.
- First draft used `resolvedTheme` and accepted a one-time flash on a cookie-less first visit; the owner rejected that and asked for the CSS-media-query fix above instead, in the same PR.
- Evidence (commands and results, SHA `fe87cd1`):
  - `pnpm lint` → 0 errors (one `react-hooks/set-state-in-effect` error from the first "mounted" draft, fixed by switching to `useSyncExternalStore`).
  - `pnpm format:check` → clean.
  - `pnpm typecheck` → clean.
  - `pnpm test` → 100 passed (100), 8 files (was 76 before this change).
  - `pnpm build` → compiled; `/` became server-rendered on demand (`ƒ`) because `layout.tsx` now reads `cookies()` — expected, not a regression.
  - `gitleaks git .` → no leaks found (104 commits scanned).
- PR #29 opened against `main` (not merged). Diff ≈ 300 lines, under the 400 cap.

Next step: P9.4 app shell (PRs #46, #47), then F2 (P9.5 UI kit, P9.6 data layer with openapi-fetch).

---

## Session 7 — 2026-11-25
P9.3 PR B (frontend/ only): Readex Pro font + move hardcoded strings into next-intl messages + a key-parity test. PR C (the rest of P9.3) is still open, so P9.3 stays unticked.

Done:
- Branched `frontend/p9-3-b-fonts-messages` from `origin/main` at `08ea043`.
- Font evidence before deciding: temporarily added `Readex_Pro` from `next/font/google` to `[locale]/layout.tsx` and ran `pnpm build`. The woff2 files were actually downloaded into `.next/static/media` (not a fallback), and both `fonts.googleapis.com`/`fonts.gstatic.com` returned HTTP 200 from the sandbox. CI runs on `ubuntu-latest` (standard outbound internet access), so this holds in CI too. Reverted the temporary change before continuing — matches the already-approved choice in `docs/design.md` §3, so no self-hosted `next/font/local` files, no license file, and no new dependency (`next/font` ships inside `next`, already pinned).
- Implemented: `Readex_Pro({ subsets: ["arabic", "latin"], variable: "--font-readex-pro" })` applied as `className` on `<html>` in `[locale]/layout.tsx`; `tokens.css` gained `--font-body: var(--font-readex-pro), ui-sans-serif, system-ui, sans-serif`; `globals.css` sets `body { font-family: var(--font-body) }`.
- Found mid-implementation: `node_modules/next/font/google/index.js` is a 0-byte file — it only works through Next's own compiler plugin, which Vitest does not run. Any test importing `layout.tsx` would crash on `Readex_Pro is not a function`. Fixed with the mock Next.js's own testing docs recommend: `vi.mock("next/font/google", ...)` added to `tests/setup.ts` (global, all tests), leaving the real build path untouched.
- Messages: `messages/en.json` and `messages/ar.json` filled with real copy (not placeholders) under `theme.toggle.*` (`groupLabel`, `light`, `dark`, `system`), `errorView.*` (`heading`, `body`, `retry`, `reference`), `home.title`. `theme-toggle.tsx` and `[locale]/page.tsx` now call `useTranslations`.
- `ErrorView` (`error-view.tsx`) changed from a built-in `lang`-keyed dict to required `strings: ErrorViewStrings` + optional `dir` props. `[locale]/error.tsx` builds `strings` from `useTranslations("errorView")` and `dir` from `localeDirection(useLocale())`. `global-error.tsx` has no next-intl context (it replaces the root layout on a fatal error outside `[locale]`), so it keeps its own small local EN/AR dict and renders the `en` entry with `dir="ltr"`, same behavior as before.
- New test: `tests/unit/messages-parity.test.ts` — recursive leaf-path comparison between `ar.json`/`en.json` (same key set) plus a check that no string value is empty, in each file separately.
- Updated existing tests for the new APIs: `error-view.test.tsx` (passes a `strings` fixture), `home.test.tsx` and `theme-toggle.test.tsx` (wrapped in `NextIntlClientProvider` with real `en.json` messages).

Evidence (commands and results, branch `frontend/p9-3-b-fonts-messages`):
- `pnpm lint` → 0 errors.
- `pnpm format:check` → all files match Prettier.
- `pnpm typecheck` → clean.
- `pnpm test` → 113 passed (113), 12 test files (was 100/8 at the end of Session 6).
- `pnpm build` → compiled successfully (Turbopack).
- Arabic subset check: after `pnpm build`, `.next/static/chunks/*.css` has 4 `@font-face` rules for Readex Pro; one has `unicode-range:U+6??,...` (the `?` is a CSS unicode-range wildcard, so `U+6??` = `U+0600`–`U+06FF`, the core Arabic block) plus Arabic Supplement/Extended-A/Presentation-Forms ranges, served from `06716fb78f125b1f-s.p.1ybfybs3k8tn2.woff2` (22,764 bytes). Confirmed `--font-readex-pro` → `--font-body` → `body { font-family }` resolve correctly in the same compiled CSS. `.next` removed afterwards (not committed).
- `gitleaks git .` → no leaks found.

Diff: 14 files changed (188 insertions, 61 deletions) + 1 new file (`tests/unit/messages-parity.test.ts`, 37 lines) ≈ 225 insertions / 61 deletions total. No `package.json`/`pnpm-lock.yaml` change — no new dependency.

Next step: PR B opened against `main`, waiting on CI/review. Not merging without Developer B's explicit go. P9.3 itself stays unticked until PR C (the rest of the phase) also lands.

---

## Session 8 — 2026-11-25
P9.3 complete (all three PRs merged). Ticked in `docs/frontend/plan.md`.

- PR A — #30, merged `41007d5`: `next-intl` `[locale]` routing, `proxy.ts`, `<html lang dir>` set on the server.
- PR B — #37, merged `7759c31`: Readex Pro via `next/font/google`; hardcoded strings moved into `next-intl` messages.
- PR C — #38, merged `308f2f9`: the logical-CSS lint rule (`local/no-physical-direction`) banning physical-direction Tailwind classes/style properties, plus a `src/**/*.css` scan test.

Next step: P9.4 app shell.

## Session 9 — 2026-11-26
Docs-only PR (`frontend/docs-f0-progress`). Ticked and updated `docs/frontend/plan.md`, no code changes.

- Ticked **P9.4** (app shell + locale switch): both PRs merged (#46, #47).
- **P9.5** progress note: 3 of 4 PRs merged (#48 primitives, #49 dialog + sheet, #54 toast). Controls (Select, Tabs) and Data display still open. Not ticked.
- **P9.6** progress note: PR 1 (#53) merged, PR 2 (#58) in review, PRs 3–4 not started. Not ticked.
- Ticked **"Co-write the api_contract.md draft"**: `docs/api_contract.md` exists on `origin/main` (identical to the local copy); `docs/backend_plan.md:39` ticks the same joint step with *"agreed at G0 in issue #1"*; `docs/decisions.md`'s G0 record confirms both developers approved.
- Ticked the **F0 gate line** (Gate G0, joint): every step above it in F0 is now `[x]`. T0.2, T0.3, T0.5 are `[x]` in `testing.md`; S‑01, S‑03, S‑04, S‑05 are `[x]` in `security.md`; `decisions.md` records Gate G0 passed by both developers, conditional on #43 and #50 merging — both confirmed merged (`ff55103`, `3932c3a`).
- Replaced the "the owner" phase-gate wording (line 16) with the co-owner gate-approver wording from `decisions.md` (2026-11-25). No occurrence of "the owner" in `frontend/CLAUDE.md`, so nothing to change there.

Next step: finish P9.5 (Controls, Data display PR) and P9.6 (PR 2 review, PRs 3–4).

---

## Session 10 — 2026-11-27
Docs-only (`docs/frontend-plan-progress`): tick P9.5, update P9.6 progress, add a P9.7 status note, re-baseline the timeline. No code changes.

Merged since Session 9 (confirmed via `git log origin/main --oneline -40`):
- #62 Select (P9.5 PR 4a) `6bb74cb`, #63 Tabs (P9.5 PR 4b) `a34d388`, #64 StatusChip + Skeleton (P9.5 PR 4c) `cb4e6a9`, #65 EmptyState + ErrorState (P9.5 PR 4d) `bb45d29`, #66 Table (P9.5 PR 4e) `fdf5e9d` — P9.5's last 4 PRs, all now merged.
- #76 TanStack Query provider + useMe (P9.6 PR 3) `bf00cc5`, #67 error-code mapper + AR/EN parity test (P9.6 PR 4) `01aed72`, #92 session refresh + CSRF retry (P9.6 PR 5) `0fb8941`.

- Ticked **P9.5**: all 12 components (Button, Input, Select, Dialog, Sheet, Toast, Tabs, Table, Badge, StatusChip, EmptyState, ErrorState, Skeleton) merged.
- **P9.6** stays unticked: PRs 1–5 merged (#53, #58, #76, #67, #92), but PR 6 — field-level validation messages (#117) — is still open, sequenced as the first PR of the P9.7 auth-screens stack.
- Added a status note under P9.7: auth screens open as PRs #117–#122 (#117 field-level validation, #118 auth route group/guard/safeReturnTo, #119 sign-in, #120 MFA challenge, #121 sign-up, #122 verify-email). T9.2/T9.3/T9.7/T9.9 and the rest of P9.7 onward left unticked.
- Re-baselined the week numbers in the timeline table to today: F0–F1 "done", F2 "done (closing: #117 open)", F3 onward shifted so week 1 starts now, same order and durations as before.

Open: #117–#122 (above).
Waiting on the backend: **I1** (real auth) before F5 can start; **Phase 8** (runs/drafts — `feat/p8.1-drafts`, `feat/p8.1-runs`, `feat/p8.1-run-rows`, `feat/p8.1-file-facts`, `feat/p8.1-runs-list-events`, `feat/p8.2-artifact-store`, `feat/p8.2-worker`, all unmerged branches seen on fetch) before F4's wizard has real upload/run endpoints to build against.

Next step: open the PR for this doc update (no code, no contract, no security impact). After merge, continue the P9.7 auth-screens stack (#117–#122) through review.

---

## Session 11 — 2026-12-01
Merged, opened and reviewed PRs today (this PR itself is docs-only); contract facts learned; the current queue.

Merged to `main` today (squash):
- #170 (`b4cae41`): error-code parity test (`frontend/tests/unit/error-messages-parity.test.ts`) against `contracts/error-codes.json`.
- #179 (`c375960`): temporary `pnpm audit` ignore for GHSA-ghv9-86vm-4v8m (`cross-spawn` command injection on Windows; the patched `7.1.0` is under 7 days old). Remove on or after 2026-12-05 by pinning `cross-spawn` `7.1.0` exactly. The Dependabot alert (Critical, transitive, dev tooling only) stays open until then.
- #118 (`1154c9d`): P9.7 PR 1, auth route group, protected-route guard, safe `returnTo`.

Open frontend PRs:
- #119 sign-in screen (head `249f3b3`, CI green), waiting for the backend developer's approval; blocks the whole stack #120–#181.
- #183 `BODY_TOO_LARGE` message mapped ahead of the contract (head `1022ed6`, +7 lines), waiting for approval.
- #185 review fixes (head `b1dcaf0`, stacked on #181): sample files are `orders.csv` and `payments.json`; admin-on-admin and anyone-on-owner member controls are hidden; members-only 409 scenarios removed.
- #188 MFA: Arabic-Indic digits (U+0660–0669, U+06F0–06F9) converted to 0–9 before the code is sent (head `a3b98fe`, stacked on #185), because the backend answers `400 MFA_CODE_INVALID` for them. Passwords and recovery codes are not touched.
- #181 invitations list (read-only), stacked.

Contract facts learned today (backend PRs):
- Members endpoints answer `403 PERMISSION_DENIED` for admin-on-admin or owner changes, never `409`.
- Draft `ETag` is a hash of the whole draft representation, not `plan_hash`; treat it as opaque and send it back as `If-Match`.
- Backend cursors are longer opaque strings now; nothing to change.
- Signed upload URLs are single-use; our upload client does one PUT and never retries, so no impact. Supabase signed upload URLs last 2 hours.
- The `202` responses of `register` and `forgot-password` have no body; our forms do not read it.
- OpenAPI is frozen as v1.0.0; `contracts/` changes need the `contract-change` label.

Next / waiting:
- Backend developer: approve #119 and #183, then merge #119 and update #120–#122 one at a time from `main`.
- After #116 reaches `main`: translate the 18 `operation_codes` (ar and en) and remove the `AHEAD_OF_MAIN` allow-list entries.
- When we add a CSP: `connect-src` must include the Supabase storage host (browser PUTs straight to it); CORS must allow our origin.
- 2026-12-05: remove the audit ignore, pin `cross-spawn` `7.1.0`.
- Queue: invitations PR 2 (invite form and cancel), `PERMISSION_DENIED` special-case removal in members once #170 is in that branch, remaining Settings items, invitation-accept page, QR for MFA, SessionGuard, saved-workflow UI, a11y/perf/e2e polish.

Next step: wait for the backend developer to approve #119 and #183; once #119 merges, update #120–#122 from `main` with `git merge origin/main` (we do not rebase), one at a time, then ask the backend developer to re-approve.

---

## Session 12 — 2026-12-02
Docs-only (this PR): tick Tests T9.1/T9.4, record why P9.6 stays unticked, add a PR-title-to-plan-step mapping. No code changes.

Landed today:
- Merged: #119 sign-in (`6fb446d`), #183 `BODY_TOO_LARGE` ahead-of-contract mapping (`bab1ad3`), #120 MFA challenge (`8380af1`), #194 Session 11 log (`0ec316e`), #206 SessionGuard (`4ea8139`).
- Opened: #204 invitation-accept page (at `/invite`), #205 its test update, #208 error codes catch-up (`operation_codes`, 18 codes, mapped with a parity test; the stale `AHEAD_OF_MAIN_PROBLEM_CODES`/`AHEAD_OF_MAIN_VALIDATION_CODES` entries removed now that the contract has them — closes the Session 11 "Next" item).
- #121 (sign-up) updated from `main` and pushed (`259a4a5`): resolved conflicts from #119/#120 landing on `main` as squashes while #121's branch still had their pre-squash commits; the real diff against `main` is the 5 files / +282 lines the PR always claimed.

Checked this session, P9.6 is still not ticked: everything in its description is verified against `main` except the ETag-aware fetch. `frontend/src/lib/api/client.ts` only has `if (response.status === 304) return` (treats 304 as non-error); there is no ETag read/cache and no automatic `If-None-Match`/`If-Match` header anywhere in `src/`. Tests T9.1 (UI kit RTL/LTR, 236 passed) and T9.4 (error-mapper parity + `ar.json`/`en.json` key parity, both in CI) are independently verified and ticked.

Decisions (recorded here, not yet in `decisions.md`):
- The merge-commit proposal for the stacked frontend PRs (#72→#159 etc., `docs/session_log.md` Session 20) is still waiting on Developer A's yes/no.
- D9 (production worker) is agreed by the owner as Vercel, including a Vercel Pro plan.
- The `main` ruleset's required status checks now include "Contract freeze (v1)" and "Backend on Postgres 17" (confirmed in `.github/rulesets/main.json`).

## Session 13 — 2026-12-02
Docs-only (same PR, #209): proof for the T9.1/T9.4 ticks, and confirms two backend PRs are on `main`. No code changes.

- **Live ruleset, as proof the T9.4 "CI check" claim is real, not just local:** `gh api repos/kzazzco2009-hub/replora/rulesets/28143100` (the `main` ruleset, `updated_at: 2026-12-02T08:09:25Z`) has a `required_status_checks` rule whose `required_status_checks` list includes `"Frontend (lint, typecheck, test, audit)"` and `"Contract freeze (v1)"` — so a PR that fails the `ar.json`/`en.json` parity check (T9.4) or the UI-kit RTL/LTR tests (T9.1) cannot reach `main`. T9.1 and T9.4 stay ticked in `plan.md`.
- **The live ruleset currently differs from the checked-in `.github/rulesets/main.json`:** live has `dismiss_stale_reviews_on_push: false` and `allowed_merge_methods: ["squash", "merge"]`, plus a `require_extra_approval_for_unattributed_changes: true` the checked-in file doesn't have; the checked-in file has `dismiss_stale_reviews_on_push: true` and `allowed_merge_methods: ["squash"]`. This matches `docs/session_log.md` Session 19/20: the backend admin temporarily enabled merge commits to land the stacked backend PRs and hasn't reverted the ruleset yet. `.github/` is shared, so no change made here — noted for when the backend developer reverts it.
- **Backend #192 and #193 are merged into `main`:** `git log --oneline main` shows `373e4ef Merge pull request #192 from kzazzco2009-hub/spike/p8.8-chain` and `f366245 Merge pull request #193 from kzazzco2009-hub/spike/p8.8-vercel` (both ancestors of the current `main` tip). These are the P8.8 Vercel/serverless-chain spikes from `docs/session_log.md`.

Next: an ETag-aware fetch (read/cache `ETag` on GET, send `If-None-Match`/`If-Match`) to actually finish and tick P9.6; then continue the auth-screens/app-pages queue from Session 11.
