# Replora Frontend — Session Log

**Read this file first at the start of every frontend session.** Then continue from "Next step".
Append a new entry per session (newest first). Record what was done, the commands run, the results and the decisions.

---

## Current status
| Item | Value |
|---|---|
| Current phase | Phase 0, frontend half (F0), done. P9.1-P9.5, P9.7, P9.8 done. P10.1, P10.2, P10.4, P10.5 done; P10.3, P10.6, P10.7, P10.9, P10.10 and P11.4 have merged parts but are still open (see the Status notes in `plan.md`). |
| Last gate passed | Planning approved. G0 agreement confirmed by both sides in issue #1. The formal G0 gate (end of Phase 0) is still open. |
| Open | Invitation-accept page (#204, #205 open). No Help page to reopen the onboarding card. Run-level issues are not mapped to nodes. The results preview is server-paged, not virtualized (wording change proposed to Developer A). No dedicated keyboard or contrast pass yet (P11.4). |
| Next step | P10.8 real backend (MSW off). #268 AI flag. Pin `cross-spawn` 7.1.2 on or after 2026-12-06 03:57 UTC. Phase 11. |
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

## Session 12 — 2026-12-04
P10.7 remaining parts, split in two PRs stacked on #234 (`frontend/p9-8-a-loading-skeletons`): a) export my data, b) delete account. Local commits only; nothing pushed.

PR a — `frontend/p10-7-a-export-data`:
- New page `settings/data` ("Your data"), linked from Settings. `POST /auth/me/export` then polls `GET /auth/me/export/{id}` every 2 s until `ready` or `failed`; the download is an `<a href download>` to the returned `url`, checked by `isSafeDownloadUrl` (moved out of `download-output.tsx` so both share it).
- Contract facts: `ExportStatus` is `{status: pending|ready|failed, url?}` with **no expiry field**, so the page states "kept for 90 days" in words and shows no date. The export id is held in page state only (no list endpoint), so a reload forgets it; the user can export again.
- Errors go through `mapProblem` (RATE_LIMITED etc.); `detail` is never rendered.
- Tests: `tests/unit/settings-export.test.tsx` (5 cases × AR/EN).

PR b — `frontend/p10-7-b-delete-account` (on top of PR a):
- New page `settings/delete-account`: a bordered danger zone (warning icon + the words "Danger zone", never colour alone; `missing` red, not saffron) and a confirmation dialog listing the consequences. `DELETE /auth/me` needs only `{password}` (`PasswordRequest`; MFA is not asked), so the confirmation is the password, not a typed word. On 202 the cache is cleared and the user goes to `/{locale}/sign-in?accountDeleted=1`, where the sign-in form shows a status notice (the server already revoked the sessions, so no logout call).
- Errors go through `mapProblem` and stay in the dialog: `PASSWORD_INCORRECT` (400), `RATE_LIMITED` (429), `OWNS_SHARED_WORKSPACE` (409).
- **Wording fix:** the old `OWNS_SHARED_WORKSPACE` text promised "delete it or transfer ownership". There is no transfer endpoint (decisions.md 2026-11-27) and the frontend has no UI to delete a workspace (`DELETE /workspaces/{ws}` exists in the API only). The new text says deletion is blocked, ownership transfer isn't available, and the app doesn't offer a way to delete a shared workspace.
- **Product gap for the owners:** a user who owns a shared workspace cannot delete their account from the app at all. Fix options: a workspace-delete UI (the API exists, frontend-only), or a transfer endpoint (backend Change Request).
- Tests: `tests/unit/settings-delete-account.test.tsx` (5 cases × AR/EN) and one new case in `sign-in-form.test.tsx`.

---

## Session 13 — 2026-12-04
P12.5 AI planner UI, two stacked PRs on #234. Local commits only until "go".

PR a — `frontend/p12-5-a-prompt-consent`: describe step gets a "Use a template" / "Describe it in words" choice (`aria-pressed` buttons + check icon). The AI choice shows a free-text prompt (required after trim, `maxLength` 4000 from `DraftCreate`), three example prompts, the sample-rows consent (off by default, reset on every mode change and every new run) and an always-visible "What will be sent to the AI" disclosure. It sends `planner: "ai"` with all uploaded `file_ids`; `share_samples` only when ticked.
- `PLANNER_BUDGET_EXCEEDED` / `PLANNER_UNAVAILABLE` are read raw in `planner-errors.ts` (not added to `PROBLEM_CODES` or `errors.problem.*`, so the parity tests are untouched and #229 won't conflict); texts live under `describe.ai.*`. The budget message shows the wait from `ApiError.retryAfter`, Western digits in AR.

PR b — `frontend/p12-5-b-explanation-disclosure` (on PR a): `PlannerExplanation` replaces the one-line explanation in the draft view. AI drafts show `explanation.text` with an "AI" badge (icon + text) and "Written by the AI, check it before approving"; template drafts still translate `key` + `params`. "What was sent to the AI" is built from `ai_disclosure.sent_fields` (known fields labelled in AR/EN, anything else collapses into one generic label, never raw) plus a sample-rows line from `samples_sent`. The `AI_FALLBACK` warning (an `Issue` in `draft.validation.warnings`) shows a status notice; its code is read raw, text under `describe.ai.*`.
- Parity tests untouched: nothing added to `PROBLEM_CODES`, `VALIDATION_CODES` or `errors.*`; `contracts/**` not edited.
- Unclear in the contract: (1) `Run` has no explanation or `ai_disclosure`, so the panel lives in the describe step's draft view, before "Review"; the run review page cannot show it unless the backend adds them to `Run` or the client keeps the draft id. (2) Where `AI_FALLBACK` appears is assumed (`validation.warnings`); the contract does not list it yet. (3) `ai_disclosure` is empty for fallback drafts, so nothing is claimed about what the failed AI call received.

---

## Session 14 — 2026-12-04
P10.10 dates and numbers, `frontend/p10-10-a-dates-timezone` (on #234). Local commit only until "go".
- New `src/lib/format.ts` (Intl: `formatDate`, `formatDateTime`, `formatNumber`, `formatBytes`; user timezone from the profile, invalid or missing falls back to the browser zone; `numberingSystem` latn by default) and the `useFormatters` / `useDigits` hooks (`src/lib/use-formatters.ts`). The digits preference (`latn` | `arab`) is display-only, in `localStorage` (`replora.digits`, try/catch), never sent to the API. A "Digits" choice in profile settings applies at once.
- Replaced the five ad-hoc `Intl.DateTimeFormat` uses (home, files, runs, workflows, members invitations), `formatBytes` (file row, upload step, files page; old `upload/format-bytes.ts` removed), the results row count, the upload percent and the files-per-run hint.
- `formatRelative` is not added: nothing shows a relative time. `ICU {n}` placeholders stay Western (no other numbers are shown through them).

---

## Session 15 — 2026-12-04
P11.4 accessibility audit harness, `frontend/p11-4-a-axe-audit` (on #234). Local commit only until "go". No page or component was changed.
- Dev dependency: `axe-core` **4.14.1**, pinned exactly (published 2026-11-16, 18 days old; MPL-2.0; it was already in the tree through `eslint-plugin-jsx-a11y`, so the lockfile only gains the direct entry). `pnpm audit --audit-level=high`: 1 high (cross-spawn, GHSA-m6qr-m48x-3xhh, the known advisory, via `eslint-config-next`) and 1 ignored critical; nothing involves axe-core.
- `tests/helpers/axe.ts` (`seriousViolations`) and `tests/unit/a11y-axe.test.tsx`: 29 screens × `ar` (rtl) and `en` (ltr), light theme: 6 auth screens inside the real auth layout; 12 app screens: home, new-run (upload and describe steps), runs, run detail, review, results, files, workflows, settings, members and security inside the real app shell; the 11 `loading.tsx` skeletons. Fails on serious or critical. A positive-control test proves the helper flags an unlabelled input.
- `color-contrast` is disabled (jsdom has no layout or CSS); contrast stays with the token contrast test (T11.3). Not covered: the dark theme (no CSS in jsdom), open dialogs and sheets, and states that need user input (upload with files, review questions, results with rows).
- Known violations are an exact-match allow-list (`KNOWN` in the test): fixing a page fails the test until its entry is removed.

| Page | Locale | Rule | Impact | Description | Nodes |
|---|---|---|---|---|---|
| new-run (upload step) | en | `label` | critical | Form elements must have labels: the `sr-only` `input type="file"` (`upload-step.tsx`) had no label. **Fixed** (p11-4-b): `aria-labelledby` points to the visible "Choose files" button | 1 |
| new-run (upload step) | ar | `label` | critical | same. **Fixed** | 1 |

All other screens: 0 serious or critical violations. The `KNOWN` allow-list is now empty.

---

## Session 16 — 2026-12-04
Two review follow-ups, stacked on #234. Local commits only until "go".

PR a — `frontend/p13-21-a-members-dialog-errors` (#175 review): a failed member removal now shows its error inside the open confirmation dialog (mapped through `memberErrorKey` → `mapProblem`, never `detail`); the dialog stays open and the confirm button retries. Role-change errors stay on the page (changing a role has no dialog). The two errors no longer share one slot, so a role error cannot mask a removal error. `removeMember` is reset when the dialog opens or closes. New tests: removal error in the dialog then retry; role error on the page only; role error does not hide a later removal error, and closing clears it (each in ltr and rtl; they fail on the old code).

PR b — `frontend/p13-21-b-run-event-types` (#151 review): `schema.d.ts` already has `RunEvent` as the union `StateChangedEvent | NodeFinishedEvent | WarningEvent`, so the hand-written type and its TODO in `run-events.ts` are replaced by `components["schemas"]["RunEvent"]`. Behaviour is unchanged: the runtime guard `isRunEvent` still filters malformed events, `seq` still only moves forward, and `RUNNING` already arrived as a `state_changed` event. There was no `node_started` handling in `src`; the one test that used it as an "unknown type" now uses `unknown_event`. New type test `tests/unit/run-event-types.test.ts`: `tsc` fails if the union gains, loses or renames a member.

---

## Session 17 — 2026-12-05
Stack #138–#175 and #181–#196, and #231–#245, merged bottom-up with merge commits, with Developer A's approval at each head.

Decisions:
- The AI planner is off in production (`NEXT_PUBLIC_AI_PLANNER`, #250 / #268).
- Email goes through Gmail SMTP until the commercial launch, then Resend on an own domain (Developer B's decision on issue #1).

Evidence: CI run 47516788020 on `main`: 87 test files, 1080 tests passed; lint, typecheck and audit green.

Next: P10.8 real backend, #268 AI flag, pin `cross-spawn` 7.1.2 on or after 2026-12-06 03:57 UTC, Phase 11.

## 2026-12-08 — minimatch 11.0.10, Dependabot alert #4 (`fix/minimatch-11-0-10`)
Low severity (GHSA-3924-r96c-gp9w), dev-only: ESLint tooling pulled 11.0.9. Override `minimatch@^11: 11.0.10` in `pnpm-workspace.yaml` (published 2026-11-30, BlueOak-1.0.0). An exact pin, because `>=11.0.10` would take 11.0.11, published 2026-12-07. 3.1.5 and 5.1.9 are untouched.

Evidence: `pnpm audit` and `pnpm audit --prod` no known vulnerabilities; `pnpm install --frozen-lockfile` up to date; `pnpm test` 1394 passed; lint, typecheck, format, build clean. Nothing ticked.

---

## 2026-12-07 — #325 review notes
Ports `in_0`..`in_9` read "Table 1".."Table 10"; `left` and `right` read "First file" and "Second file" (the order picked, not screen sides), in both locales.

---

## 2026-12-07 — #326 review fix
The file line shows only when `definition.workflow_version` is null (a run from a draft). On a replay or remapped run the input labels name the files the draft was planned with.

---

## Session 18 — 2026-12-07 (RUN_CRASHED copy)
`feat/run-crashed-copy`: EN and AR copy for `RUN_CRASHED` (#333), without `params.attempts`. Removed the run, problem and validation ahead-of-main lists and the stale `FILE_INTEGRITY` entry. The Phase 14 operation list stays until #253 merges.

Evidence (`bc754be`): `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean; `pnpm vitest run error-messages-parity review-continue-copy run-review run-plan`: 264 passed.

Found, not fixed (backend): `to_run` returns `review_issues` only for `NEEDS_REVIEW`, so the `RUN_CRASHED` and `RUN_TIMEOUT` copy of a `FAILED` run never reaches the UI.

Next: raise that gap with Developer A.

---

## Session 19 — 2026-12-07 (T13.4 replay e2e)
`test/t13-4-replay-e2e`: `e2e/replay.spec.ts` covers the replay dialog and the mapping editor at 390x844, 820x1180 and 1280x800; axe in `en` and `ar` on phone and laptop. Local only, not in CI.

Bug found and fixed: a `Select` list had no maximum height, so a long file list ran off the screen (58% visible in the repro at 400 px high).

Evidence: `playwright test replay.spec.ts` three times, 15 passed each; `a11y`, `keyboard`, `golden-flow` 218 passed; 77 unit tests; lint, typecheck, format clean. No known issues added.

Next: Developer A ticks T13.4 and G13.

---

## Session 20 — 2026-12-07 (S-61 CSP, S-66 headers)
`feat/s61-csp-headers`: a nonce CSP from the proxy (`src/lib/csp.ts`), static security headers and `poweredByHeader: false` in `next.config.ts`, optional `STORAGE_ORIGIN`. Supersedes #217.

Deviation: `style-src 'self' 'unsafe-inline'` (Radix style attributes). S-61 in both security docs needs it.

Evidence: unit `csp`, `next-config`, `proxy` 41 passed; `csp.spec.ts` on dev 8 passed; `csp` + `golden-flow` on a production build 10 passed; `golden-flow`, `a11y`, `keyboard` on dev 218 passed. Route table of `pnpm build` same as `main`.

Next: Developer A re-runs the ZAP baseline.

CI fix: the two locale layout tests mock `headers()`, and one asserts the nonce on the theme script. `pnpm test`: 1417 passed.

---

## 2026-12-07 — S-60 XSS guard and returnTo dot segments

- Lint (`src/**`): `react/no-danger` (also on components), `no-eval`, `no-new-func`, and `no-restricted-syntax` for `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`, `document.write` and a spread `dangerouslySetInnerHTML`.
- `safeReturnTo` rejects `.`/`..` path segments, plain or encoded.
- Evidence: `vitest run lint-xss safe-return-to proxy sign-in-form mfa-form session-guard accept-invitation` 121 passed; `playwright test xss.spec.ts` 3 passed (setup, en, ar); lint, typecheck, format:check clean.

---

## 2026-12-07 — T9.4 copy for every error code

- Added EN and AR copy for 29 codes (7 `run_codes`, 17 `workflow_codes`, 5 `planner_codes`); a refused plan now shows its workflow code's message, not "invalid value".
- The parity test fails on any contract code without copy in either locale; no code is allowlisted.
- Found: the API sends no issues for a FAILED run (so `RUN_TIMEOUT`, `RUN_CRASHED`, `OUTPUT_MISSING` have copy but never show), and the UI renders no planner warning except `AI_FALLBACK`.
- Evidence: 15 touched test files, 376 passed; lint, typecheck, format:check clean.

---

## 2026-12-07 — T10.7 empty states with a primary action

- Empty Files, Runs and Workflows show one line on what the place is for and one link to `/new-run`; filtered "no results" states stay as they were, without the link.
- Home keeps its single action at the top; its empty recent runs use the design.md §5 wording.
- Evidence: `vitest run files-page runs-history workflows-list home button messages-parity empty-state` 266 passed; `playwright test empty-states.spec.ts` 3 passed (setup, en, ar, 390 px, new user); lint, typecheck, format:check clean.

---

## 2026-12-07 — Save as workflow sends a save key (#306)

- Every save sends `Idempotency-Key`: kept for a retry of the same name and draft in the same dialog, new after a change, in a new dialog, and after `IDEMPOTENCY_KEY_MISMATCH` (own short message).
- Offering the save on the run page via `Run.draft_id` is a proposal in the PR only, not built.
- Evidence: 10 touched test files, 316 passed; lint, typecheck, format:check clean. Not run against the real backend (`e2e/replay.spec.ts` is not on `main`).

---

## 2026-12-07 — T9.5, T9.7, T9.8 (`test/t9-5-7-8-shell-auth`)
`e2e/auth-sizes.spec.ts` (390, 820, 1280 px × en/ar) and `e2e/shell.spec.ts` (navigation at 1440/820/390, no scroll at 320, skeletons and layout shift at 390 and 1280). Local only, not in CI.

Fixed: settings scrolled sideways at 320 px (381 px); sign-up and sign-in sometimes lost focus after a server error (27 of 60 throttled submits).

Findings, not fixed: first-visit Home shifts when the onboarding card arrives (0.21 phone, 0.06 laptop); empty and malformed fields show the browser's own bubble, not app copy.

Evidence: `playwright test shell.spec.ts auth-sizes.spec.ts auth.spec.ts` twice, 52 passed each; `pnpm test` 1396 passed; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-07 — T10.1, T10.2, T10.11 (`test/t10-1-2-11-wizard-onboarding`)
`e2e/wizard.spec.ts` (full wizard, 3 sizes × en/ar × light/dark), `e2e/uploads.spec.ts` (edge cases, en/ar), `e2e/onboarding.spec.ts` (sample run, dismiss, reopen, en/ar). Local only, not in CI.

Fixed: a dropped upload offered no retry.

Findings, not fixed: a ZIP uploads but no plan can be made from it; a duplicate file is not flagged; after "too many files", removing one leaves the rest blocked; there is no Help screen (reopen is in Settings).

Evidence: `playwright test wizard.spec.ts uploads.spec.ts onboarding.spec.ts` twice, 31 passed each; `pnpm test` 1396 passed; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-07 — T10.8, T10.10 (`test/t10-8-10-history-time`)
`e2e/history.spec.ts` (back, forward and refresh in the wizard, en/ar) and `e2e/time-zones.spec.ts` (Cairo and Riyadh, both sides of Egypt's 2026 clock changes read from the browser's Intl, en/ar). Local only, not in CI. No product change.

Findings: Upload and Describe are not in browser history and a refresh loses them (and a just-created draft); a new account shows UTC until a timezone is saved; the run page shows no time.

Evidence: `playwright test history.spec.ts time-zones.spec.ts` twice, 23 passed each; `pnpm test` 1394 passed; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — P11.1, T11.1: every screen (`test/p11-1-all-screens`)
`e2e/support/screens.ts` was missing only the workflow detail page (`/workflows/[workflowId]`); added, with a saved workflow in the shared seed. The workflows list is therefore shot with one row, not its empty state. Still left out on purpose: `error.tsx`, `global-error.tsx`, dev-only `tokens-preview`. No axe violations found, `KNOWN_ISSUES` stays empty.

Evidence: `playwright test a11y keyboard reduced-motion` twice, 250 passed each; `pnpm e2e:shots` 26 passed (300 shots); lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — T11.6: visual baselines (`test/t11-6-visual-baselines`)
`pnpm e2e:visual` (`e2e/visual/`, its own config) compares 144 committed screenshots (5.3 MB): the six MVP-flow screens in all 12 combinations, the others light theme at 390 and 1440. Fixed clock and timestamps, ids masked. Generated on the Codespace's Linux image.

Found: run progress names every step "Workflow step" (`run-progress.tsx` passes `title_key` to `operationTitleKey`, which takes an operation id). Not fixed here; the baselines show it.

Evidence: `pnpm e2e:visual` twice after generating, 145 passed each, no diffs; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — G11 evidence and kits (`docs/g11-evidence-and-kits`)
P11.2 findings now in the repo: `p11-findings.md` (rounds 1 and 2) and `p10-8-findings.md`, copied unchanged from the working notes. They are snapshots of 2026-12-05/06, so "open" and "not yet pushed" mean then. Several screens were machine-checked only, as `p11-findings.md` lists.

Kits for the work only people can do: `t11-5-screen-reader-kit.md` and `t11-7-usability-kit.md`. Neither test has been run.

Evidence: docs only; secret and email scan of the four files clean. Nothing ticked.

---

## 2026-12-08 — run progress step names (`fix/run-progress-step-names`)
Every station read "Workflow step": `run-progress.tsx` passed the registry's `title_key` to `operationTitleKey`, which takes an operation id. It now uses the node's own `operation.id` (no `/operations` request on this page), and an unknown operation reads "Step {number}". `golden-flow.spec.ts` asserts the names in en and ar.

Evidence: `playwright test golden-flow` twice, 3 passed each; `vitest run run-progress messages parity i18n` 275 passed; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — P17.4: Lighthouse baseline (`test/p17-4-lighthouse`)
`pnpm lighthouse` audits six key screens, en and ar, mobile and desktop, on a production build with the e2e backend; results in `lighthouse.md`. `lighthouse` 13.6.0 added (dev). Mobile performance (63–80), LCP and, on four screens, the 200 KB JS budget miss their targets; no product code changed.

Evidence: `pnpm lighthouse` twice in a row, 2 passed each; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — P17.7: Firefox and WebKit (`test/p17-7-cross-browser`)
`pnpm e2e:browsers` runs the golden flow, the keyboard spec and axe on the six key screens in Firefox 159 and WebKit 27.2 (Playwright 1.65.1). Found one engine-only bug, fixed: after Approve, focus fell to `<body>` and WebKit tabbed on from the end of the page, so Tab never reached "Open run". No `KNOWN_ISSUES` entries. Not the full suite of T17.7.

Evidence: `pnpm e2e:browsers` twice, 147 passed each; Chromium `keyboard golden-flow` 26 passed; `vitest run run-review` 22 passed; lint, typecheck, format clean. Nothing ticked.

---

## 2026-12-08 — 320 px and 44 px targets (`test/t11-320-and-targets`)
`e2e/narrow.spec.ts`: every screen in `screens.ts` at 320 px, en and ar: no sideways page scroll, no clipped primary button, controls at least 44×44 px (links inside running text excepted). Fixed: the signed-out header overflowed (342 px); the "Replora" link and the standalone auth links were 20–40 px tall. Known: settings is 381 px wide, fixed by open #345. Only each screen's first state is measured (no open menus or dialogs).

Evidence: `playwright test narrow` twice, 49 passed each, against a warm `pnpm dev` with longer timeouts: the disk was too slow for the committed 5 s wait in `auth.setup.ts`. `vitest run` on the auth tests 195 passed; lint, typecheck, format clean. Nothing ticked.

---

## Frontend — 2026-12-08: Save as workflow on the results page (`feat/results-save-workflow`, on #344)
- A `SUCCEEDED` or `PARTIAL` run with a `draft_id` and no `workflow_version` offers it; sends `{name, draft_id, run_id}`. `origin/main` was merged into the branch for `run_id` (#364).
- The API doesn't link a run to the workflow saved from it, so the browser keeps the id (`localStorage`) and offers saving again if that workflow answers 404. Another browser offers it again.
- Fixed in the shared dialog: `autoFocus` lost the opener, so focus didn't return to the button.
- Checks: `vitest run` on 19 touched and dialog files 260 passed; typecheck, lint, format:check clean. Playwright (new `save-run`, golden flow, and a11y, keyboard, reduced motion for results and the plan step) 26 passed, twice. Nothing ticked.

---

## Frontend — 2026-12-15: security gaps G1, G2, G3, G7 and the S-F2 text (`fix/frontend-security-gaps`)
Source: `docs/frontend/security-review.md` (P17.5). Nothing ticked.
- G1 and S-F2: `docs/frontend/security.md` S-61 now says `style-src 'unsafe-inline'` (accepted exception, as in `docs/security.md`); S-F2 says delete account asks for the password, delete workspace is not offered in v1 (no screen, no API), delete file and cancel run have a confirm dialog.
- G2: `e2e/storage-security.spec.ts` allows the `replora.new-run.` prefix in `sessionStorage` and opens `/new-run` with `orders.csv` before the check. Not run here (needs the e2e stack); typecheck and lint only.
- G3: `tests/unit/safe-download-url.test.ts`, a table test (17 cases).
- G7: CI job `Semgrep (frontend)` in `.github/workflows/ci.yml` (shared file, needs Developer A's review), semgrep 1.189.0 pinned by digest, `p/typescript p/react p/nextjs p/secrets`, `--severity ERROR --error`; `frontend/.semgrepignore`. Same command run by hand in Docker: 0 findings, 244 files.
- Skipped (not frontend-only or not XS): G4 (Vercel settings, Developer A), G5 (error-tracking SDK, M), G6 (#418 is Developer B's PR), G8 (e2e in CI, M).
- Checks: vitest on the new test 17 passed; typecheck, lint, format:check clean.
- Follow-up on the same branch: `.github/rulesets/main.json` now requires `Semgrep (frontend)`. `backend/tests/unit/test_repo_rules.py` 2 passed (the required checks equal the CI job names). The live ruleset does not change on merge: the admin runs the `gh api -X PUT` in `.github/rulesets/README.md`.

---

## Frontend — 2026-12-15: `/new-run` under the NFR-8 budget (`perf/new-run-bundle-nfr8`)
- `components/features/describe/lazy-describe.tsx`: the Describe step (Select, draft screens, AI prompt) loads on demand; the wizard starts the fetch once there is a ready file, and renders the step in the first frame when the code is there (the first attempt, a lazy Select, broke Tab after picking a template).
- `pnpm build && pnpm budgets`: `/new-run` **228.0 → 185.4 KB**. Unchanged and not touched: workflows/[id] 219.8 → 220.0, settings/members 220.1 → 219.7, runs/[id] 205.3, review 203.8, results 202.7. `messages.precompile` not applied (under budget without it).
- Checks: vitest on new-run, describe, draft, wizard and lazy-describe 89 passed; Playwright (production build) wizard, golden-flow, keyboard 41 passed; typecheck, lint, format:check clean. Nothing ticked.

---

## Frontend — 2026-12-15: Arabic copy wording (`fix/ar-copy-wording`)
- `messages/ar.json` only: the filter operator `one_of` was "أحد القيم", now "إحدى هذه القيم" (the only place the phrase appeared; no filter_rows error copy had it). OCR_* not touched.
- `ZIP_MEMBERS_SKIPPED` had no plural at all ("بعض الملفات ..."). It now has `one`/`two`/`few`/`many`/`other` forms using `count` and `countText`, as `TABLES_IGNORED` does; `docs/ops_step1_design.md` says the issue carries `count` (and `names`). The backend does not emit this code yet. Rendered for 1, 2, 3, 10, 11, 99, 100, 101 with next-intl: reads correctly for each. English now has the same plural (`one`/`other`, with `countText`) because the Arabic plural made the parity test `T9.3 has the same plural messages in English` fail in CI on the first push; keys identical.
- Checks: the first push's local run did not include `i18n-forms.test.ts`; the English fix was made from the CI log without a local run (Codespaces hours used up), so CI is the check. Nothing ticked.

---

## Frontend — 2026-12-15: check-build findings use `/` on every OS (`fix/check-build-posix-paths`, #490)
- `scripts/check-build.ts`: a finding's name is now `path.relative(root, file).split(path.sep).join("/")`, so Windows no longer reports `\`. What the check finds is unchanged.
- Checks (Linux): `vitest run tests/unit/check-build.test.ts` 23 passed; typecheck, lint, prettier clean. The 18 Windows failures were not rerun (no Windows machine here); Developer B should rerun them on Windows.
