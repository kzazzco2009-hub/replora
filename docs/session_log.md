# Replora — Session Log

**Read this file first at the start of every session.** Then continue from "Next step".
Add one entry per session, newest at the top. For each step, record what was done, the commands run, the results (pass/fail counts) and the decisions made. **Keep this file short:** when a session is more than 3 sessions old, move it to `session_log_archive.md`.

> **Start here (next session). Claude: before anything else, ask Developer A to run these commands in PowerShell, one at a time, and paste the output. Don't start any work until they have.**
>
> ```powershell
> cd D:\Projects\replora
> git fetch --all --prune
> git switch feat/p12-ai-planner
> git pull --ff-only
> git status --short
> git worktree list
> gh pr list -R kzazzco2009-hub/replora --state open --limit 200
> ```
>
> `git status --short` must print nothing (on the first machine it may show ` M docs/plan.md`: a stray change that cuts the P17.8 line; run `git restore docs/plan.md` once Developer A confirms). **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Worktrees: see step 4 of "Resume on any machine" below. Remove any you don't need with `git worktree remove <dir>`. Then read "Current status" and Session 40, and continue from "Next step".

---

## Current status
*Final state of Session 41 (2026-12-09, about 18:45 UTC). Start the next session here.*

| Item | Value |
|---|---|
| Phase | **0–8, 12, 13 done.** **9–11 (frontend):** gates open. **14: open**. `main` is merged up the stack #252 → #262, and the heads have been posted for the frontend's one-batch approval. **15:** drafts #272 → #281, **16:** drafts #389 → #394: both carry Phase 14 and `main` (pushed; see Session 41). **17:** T17.5 done (#398, to merge); P17.5/P17.6 close when the frontend's S‑63 e2e **#402** merges. **18:** P18.4 draft #395. **Progress (with #396, #398):** **105/143** steps. |
| Last full runs | Phase 15 top `aac64c8`: **3352 passed**; Phase 16 top `ca7da37`: **3411 passed** (13 skipped each); frontend 1493 passed, **1 expected failure** (parity test: Phase 15/16 copy is in the frontend's #371/#405, not on `main` yet). Phase 14 top `77c9acc` (with `main` `a00f9fc`): **3269 passed**, 13 skipped; frontend **1490 passed**, typecheck, lint, ruff and gitleaks clean; drift 0 and `schema.d.ts` unchanged at every level. #397 `0753a44`: vitest 1484 passed, CI 5/5. |
| `main` | **`2ef41de`** (#399 `a00f9fc` merged by Claude; #396 `0d5e4ae` and #398 `2ef41de` merged by Developer A). **green** at `2ef41de`. |
| Open PRs (backend) | **#397** `0753a44`: CR agreed by the frontend (7546931201); `schema.d.ts` regenerated; waits for their approval. **Phase 14** heads: #252 `81788ba`, #253 `4c5726d`, #254 `fc8d29e`, #255 `01d0a80`, #257 `a5cad44`, #258 `3479c61`, #260 `f7f5ce4`, #261 `7692c9b`, #262 `77c9acc`: wait for the frontend's batch approval (the push dismissed #252/#253's). #395 `146ed64` (`main` merged; **CI 5/5 incl. Postgres 17**, so the RLS tests pass). **#408** `20da88b`: lands the log on `main`, CI 5/5, waits for the frontend's review. **Phase 14 CI:** the latest run on every PR #252 → #262 is all green. |
| Open PRs (frontend) | 20 approved by Developer A (Session 40); theirs to merge now that `main` is green. #400, #407: our comment reviews are still open. Dependabot **#377, #384**: Frontend check red from their rebase onto the old red `main`; they need another rebase, then review. |
| Frontend replies | **All read up to 2026-12-09 18:00 UTC** (the newest is 7547141099 on #399). Missed in Session 40 and handled now: **7546931201** (#397 agreed) and **7541045973/7547141099** (they asked *us* to merge #399). Our last post: **#1 7562012728** (final state: review list, done tonight, their side, our order). |
| Waiting on frontend | Approve #397 at `0753a44` and #408 at `20da88b`; one-batch approval of Phase 14 at the heads above; merge their approved chain; fix #400, #407; rebase #377, #384; ZIP shape (`member_paths`); Phase 16 copy later. |
| Waiting on Developer A | **#221:** Developer A reported an error resolving it; #221 itself merged on 2026-12-03 (`8e966fd`) and nothing local points to it, so we need the exact error text. Local `docs/plan.md` stray change (cuts P17.8 mid-word): `git restore docs/plan.md` if it's an accident. Rotate staging secrets before Phase 18. Approve G14 when reported. |
| Next step | 1) Read #1 and the PR reviews after **7562012728**. 2) When the frontend approves Phase 14 at the posted heads, with CI green: merge #252 → #262 in order (`gh pr merge N --merge --match-head-commit <sha>`; a merge retargets the child, so check its approval is still there); tick P14.1–P14.5 and T14.1–T14.6; report G14 to Developer A. 3) Merge #397 once approved. 4) When #402 merges, tick P17.5 and P17.6. 5) Review #377/#384 after their rebase. |
| Blockers | None on the backend; the next move is the frontend's approvals. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: `git switch main; git pull --ff-only`. `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run python -m app.ocr.models` (only on a Phase 16 branch); `uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the #1 comments after 7532600669.
4. Worktrees (all clean, all pushed): `.wt-p14` (Phase 14, top #262), `.wt-p15` (Phase 15, top #281), `.wt-p16b` (Phase 16 branches and `feat/p18-4-rls`; `backend/models/ocr` fetched there), `.wt-runfilter` (#397), `.wt-legal` (#219/#370), `.wt-rls` (#395), `.wt-logpr` (#408), `.wt-ocr` (spike/d6-rapidocr, keep). Folders that are not worktrees, first machine only: `.wt-t14-6-check`, `.wt-ocr-real` (stress pages),. Remove each worktree after its PR merges; on another machine, recreate with `git worktree add .wt-x <branch>`.
5. Docker Desktop is used for local Postgres 17 (`docker run --name replora-pg17 … -p 55432:5432 postgres:17`, stopped) and for ZAP/semgrep.

## P8.8 spike: results (2026-12-01/02)
**All T8.10 items pass** (posted on #1, 7329903475): D1 bundle **36.01 MB**; D2 cold start (12 samples, 10 min apart, all cold) **p50 2.20 s, p95 2.64 s, max 2.71 s**, warm p50 0.27 s, p95 0.29 s; D3 login through 6543 **0.51 s**; D4 6-node run **SUCCEEDED in 14.9 s** from one kick (1 external + 14 self-chained `/worker/step`, all 200); D5 50 MiB raw-body PUT 200 to Supabase, `complete` → `ready`; D6 CORS preflight and PUT allow `http://localhost:3000`, `PUT`, `Content-Type` (`*`, no credentials).
- **Live staging:** preview `replora-api-staging-js04qxkuo-khaledelsaidhagar.vercel.app` (protected; built with the rotated `WORKER_SECRET`). The older preview `j5c9pmdoz` was removed. A domain-less production deployment `hfkuqlezg` (`--prod --skip-domain`, protected) holds the "first deployment" slot; the public alias `replora-api-staging.vercel.app` answers 404. **Kept (Developer A, 2026-12-02):** it becomes the Phase 18/19 staging. **Before reuse at Phase 18:** rotate every secret (the DB password once landed in PowerShell history).
- **Findings:** (1) a project's first deploy is forced to production; it ran public without env vars until removed (Phase 19 runbook). (2) The console mailer printed the verify-email **token** to the function log: production must refuse to start without a real sender. (3) Supabase upload URLs last 2 h (S‑34: 10 min); proposal: reject `complete` after 10 min. (4) Python on Vercel has no `waitUntil`: steps chain by a 1 s fire-and-forget request (#192 logs a failed kick). (5) `getpass` took no input in Developer A's terminal; the scripts read `P88_BYPASS`/`P88_WORKER_SECRET` set with `Read-Host`.
- **D9 proposal** (Developer A agreed; frontend pending): keep functions + DB job table + self-chained steps; add a cron safety net in P19.3 (Hobby crons are daily, so production needs Vercel Pro for per-minute kicks); Vercel Queues if the P18.8 load test shows stalls; container worker last.

### How it was run (kept for Phase 18/19)
The full step file is `replora_p8.8_steps.txt` in the repo root of **the first machine only** (git-excluded). This section is the portable copy.
- **Part A, done:** Supabase project `replora-staging`, ref `zkqpmjvkfircfsbhwuzz`, **eu-central-1** (Frankfurt), Project URL `https://zkqpmjvkfircfsbhwuzz.supabase.co`; pooler user `postgres.zkqpmjvkfircfsbhwuzz`, host `aws-0-eu-central-1.pooler.supabase.com`, **6543 = app (transaction)**, **5432 = migrations (session)**, both with `?sslmode=require` and the password URL-encoded. Bucket `replora-files` (private, 50 MB). Staging migrated to **`0008 (head)`**. Vercel **Hobby**, CLI 68.0.0. Secrets (DB password, `sb_secret_…`, JWT_SECRET, MFA_KEY, WORKER_SECRET, OpenRouter key) are in Developer A's password manager, never in chat or git.
- **Part B, done:** #191 SupabaseStorage + `prepare_threshold=None`; #192 `/api/internal/worker/step` and `/boot`, `app/vercel.py`, `vercel.json` (fra1); #193 `backend/scripts/spike/{run_checks,cold_start}.py`.
- **Part C: C1–C4 done.** Project **`khaledelsaidhagar/replora-api-staging`**, linked from `backend/` (`.vercel/` and the generated `backend/.gitignore` are excluded locally in `.git/info/exclude`; add `.vercel` to the root `.gitignore` in a later PR). "Enable access to System Environment Variables" is ON. **12 Preview env vars set** (Secret: DATABASE_URL, JWT_SECRET, MFA_KEY, WORKER_SECRET, OPENROUTER_API_KEY, SUPABASE_SECRET_KEY; Config: APP_ENV=production, SUPABASE_URL, SUPABASE_BUCKET=replora-files, DATA_DIR=/tmp/replora, APP_URL=http://localhost:3000, ALLOWED_ORIGINS=["http://localhost:3000"]). The Protection Bypass for Automation secret (C3) was created before the deploy.
- **C5/C6 (deploy):** in `backend\`: `vercel deploy --environment preview --logs --yes` (the very first deploy must be `--prod --skip-domain`, see finding 1) → the preview URL; health through the bypass: `curl.exe -s -o NUL -w "%{http_code}" -H "x-vercel-protection-bypass: $b" $u` with `$b = Read-Host` and short lines (long pasted lines got split).
- **D:** D1 from `vercel inspect <url>` (`λ fastapi (36.01MB)`). D3–D5: set `$env:P88_BYPASS` and `$env:P88_WORKER_SECRET` with `Read-Host`, then `uv run python scripts/spike/run_checks.py <url> [--chain-only]`. D2: `uv run python scripts/spike/cold_start.py <url> 12 600` (about 2 h). D6: `curl.exe -i -X OPTIONS <signed-upload-url> -H "Origin: http://localhost:3000" -H "Access-Control-Request-Method: PUT" -H "Access-Control-Request-Headers: content-type"`.
- **Debugging:** `vercel logs requests --deployment <url> --json -n 1000 --query 'requestPath:"/api/internal/worker/step"'` (Hobby keeps about 30 min of logs); `vercel curl <path> --deployment <url>` reaches a protected preview with the CLI login.
- **Lessons:** paste secrets at the `Read-Host` / `vercel env add` **prompt**, never in a command (the URI once landed in the PowerShell history; the lines were removed). Don't connect the Git repository in Vercel (it's on the frontend's account, and CLI deploys are enough). Answer N to "Customize settings?".

**Notes:**
- `gh` works from PowerShell only. In PS 5.1, pipe to `ConvertFrom-Json` and loop with `foreach`. PowerShell variables don't survive between Claude tool calls: put SHAs in literally, or keep the sequence in one script.
- Write commit messages with `[IO.File]::WriteAllText` (no BOM) and use `git commit -F`.
- Approving PRs and deleting remote branches are blocked for Claude; Developer A runs those. Every push dismisses approvals on PRs based on `main`; check reviews in a **separate** call before any push.
- **Claude's sandbox:** files Claude writes **outside** `D:\Projects\replora` don't reach the real disk (a handover file there would be lost). Keep handovers in this log. Use a worktree inside the repo (`.wt-*/`, git-excluded) when Developer A is using the main clone.
- **PowerShell variable names ignore case:** `$R` and `$r` are the same variable (it broke a merge loop once).
- Docker Desktop must be running for local Postgres tests; otherwise CI's Postgres job is the proof.

## Phase tracker
| Phase | Steps | Tests | Security | Gate approved |
|---|---|---|---|---|
| 0 Foundation | 11/11 | 7/7 | 5/5 | ☑ G0 2026-11-26 |
| 1 Contracts | 7/7 | 6/6 | 2/2 (S‑11 re-checked at G3) | ☑ G1 2026-11-26 (Developer A; stack merging) |
| 2 Validator | 6/6 | 8/8 | 1/1 | ☑ G2 2026-11-26 (Developer A; stack merging) |
| 3 Engine | 9/9 | 11/11 | 1/1 (S‑13 timeouts at T17.6) | ☑ G3 2026-11-26 (Developer A; stack merging) |
| 4 Persistence | 7/7 | 8/8 | 2/2 | ☑ G4 2026-11-27 (pre-approved by Developer A; stack merging) |
| 5 Auth | 11/11 | 15/15 | 10/10 | ☑ G5 2026-11-27 (backend; pre-approved by Developer A; I1 with the frontend) |
| 6 Files | 7/7 | 10/10 | 7/7 + S‑29 rest (S‑35 partly at T15.2/T17.6) | ☑ G6 2026-11-27 (backend; pre-approved; I2 with the frontend) |
| 7 First pipeline | 6/6 | 12/12 | 1/1 (S‑37 CSV part; XLSX at T14.6) | ☑ G7 2026-11-27 (backend; pre-approved) |
| 8 API + worker | 9/9 | 10/10 | 6/6 | ☑ G8 (on `main` via #223, 2026-12-04) |
| 9 FE foundation | 8/8 | 6/9 (T9.4, T9.5, T9.8 wait for #342, #348) | S‑60, S‑61, S‑66 merged (#341, #338) | ☐ (frontend) |
| 10 FE core flow | 10/10 | 6/11 (T10.1 ZIP, T10.2, T10.7, T10.8, T10.10 wait for #343, #349–#353) | S‑65 met | ☐ (frontend) |
| 11 UX + a11y | 2/5 (P11.1, P11.4) | 5/7 (T11.5, T11.7 need people) | — | ☐ (frontend) |
| 12 AI planner | 5/5 | 6/6 | 5/5 | ☑ G12 2026-12-06 |
| 13 Replay | 4/4 | 4/4 (T13.4 #337) | — | ☑ G13 2026-12-08 (Developer A) |
| 14 Formats A | 5/5 written (drafts #252–#262, rebased 2026-12-07) | T14.1–T14.6 tested (Excel + LibreOffice) | S‑38, S‑39 tested | ☐ |
| 15 Formats B | 5/5 written (drafts #272–#281, rebased 2026-12-08) | T15.* tested in drafts | S‑41, S‑42 tested in drafts | ☐ |
| 16 Formats C | P16.3 ticked; P16.1, P16.2, P16.4 backend written (drafts #389–#394) | T16.1–T16.4 CI parts tested in drafts | S‑43 tested in drafts | ☐ |
| 17 Hardening | P17.2, P17.3 ticked; P17.5 backend part (#323); ZAP #335; P17.6 after #328/#333 | T17.2, T17.4 done | Phase 17 notes in `security.md` | ☐ |
| 18 Supabase | 0/8 (P18.4 draft #395) | 0/7 | S‑40 tested in draft | ☐ |
| 19 Vercel | 0/8 (P19.2 mailer in #263) | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 19–35 are in the archive too.

---

## Session 41 — 2026-12-09 evening (`D:\Projects\replora`, `.wt-runfilter`, `.wt-p14`): #399 merged, `main` green, Phase 14 `main` merge
Developer A: "check frontend replies from the last message and implement all actions; error resolving PR #221".
- **Replies:** nothing new on #1 after 7551790755, but Session 40 had missed two PR comments: **#397 7546931201** (CR agreed; approves after `schema.d.ts` is regenerated) and **#399 7541045973/7547141099** (they asked Developer A to approve *and merge*; we had asked them to merge).
- **#399 merged** (`gh pr merge 399 --merge --match-head-commit cb2073c`; approved by Developer A, CI 6/6, CLEAN) → `a00f9fc`. **`main` green** (run 48363393927).
- **#397:** merged `origin/main`; `pnpm -C frontend gen:api` → +2 lines (`run_id`); prettier clean; typecheck and lint OK; vitest **1484 passed**; `test_workflow_from_run.py` 5 passed; drift exit 0; gitleaks clean; pushed `0753a44`; CI 5/5.
- **#396/#398:** closed and reopened them (approvals kept) for a fresh CI on the new `main`: all required checks passed. **Claude's `gh pr merge 396` was blocked by the permission check.** Developer A runs:
  ```powershell
  gh pr merge 396 -R kzazzco2009-hub/replora --merge --match-head-commit 908a9904dfe9a4751ffddd0ef5c1049a895a90c8
  gh pr merge 398 -R kzazzco2009-hub/replora --merge --match-head-commit ae15c05df6815cdf79d88cca130e074e40c62a5e
  ```
  The first try failed (`Could not coerce value "908a990c" to GitObjectID`): `--match-head-commit` needs the **full 40-character SHA**, and the short SHA Claude gave for #396 was wrong too. With full SHAs, **both merged** (`0d5e4ae`, `2ef41de`). `git merge-tree` had shown #396 × #398 clean.
- **Phase 14 (`.wt-p14`):** merged `origin/main` into `feat/p14-formats-design`, then each branch into the next, up to `feat/p14-9-pipelines`. The only conflicts were in `feat/p14-2-contract`'s `codes.py` and `error-codes.json`: I kept both sides (the Phase 14 codes, then `NODE_TIMEOUT`, with the JSON valid). At every level the drift check passed and `gen:api` gave no diff. Top: **3269 passed**, 13 skipped (`pytest -q -p no:randomly`, 7m49s); frontend typecheck, lint and **1490 passed**; ruff and gitleaks clean. #396/#398 merge cleanly into the top and the bottom (`git merge-tree`). Fast-forward pushes of all 9 branches (heads in "Current status").
- **Dependabot #377/#384:** Frontend check red (rebased onto the old red `main`); flagged for another rebase.
- **#221:** merged 2026-12-03 (`8e966fd`, approved, CI green). No comments, no local branch or worktree for it, and no failing check. **We need the exact error from Developer A.**
- Posted on #1 (**7560909195**): #399 merged, `main` green, #397 ready, Phase 14 heads, the open items. Moved Sessions 36–37 to the archive.

- **Later (Developer A: yes to all three):**
  - **Phase 15/16 drafts:** the local branches were stale 12-05 copies (every local-only commit had the same subject on the remote), so I reset them to the remote. Then merged `feat/p14-9-pipelines` up #272 → #281 → #389 → #394. Conflicts: `codes.py`/`error-codes.json` in `p15-2-contract` and `p16-2-contract` (kept both); `detect.py` in `p15-3-detect` (#254's 64 KB cap + Phase 15's macro check on any `vbaProject.bin`) and `p15-5-docx` (the capped read inside Phase 15's wider `except`), detection tests 241 and 246 passed; `decisions.md` (kept all rows) and `security.md` (`main`'s S‑13 text with Phase 16's 300 s `maxDuration` sentence) in `p16-6-pipelines`. Drift 0 and no `schema.d.ts` diff at every level. Phase 15 top **3352 passed**, Phase 16 top **3411 passed**; ruff and gitleaks clean; frontend typecheck and lint OK, vitest 1493 passed and 1 failed: `error-messages-parity` lacks the Phase 15/16 codes, whose copy is in the frontend's #371/#405 (not on `main`); it clears when those merge and `main` goes up the stack. Pushed all 13 (fast-forward).
  - **#395:** merged `origin/main`; one Alembic head (0015 after 0014); the RLS and migration tests pass on SQLite (7 passed; the Postgres-only ones run in CI, Docker was off); drift 0; pushed `146ed64`.
  - **#408:** `docs/session-log-41` from `main` with only the two log files (not from the log branch, which auto-delete would remove). The commit message was corrected with `--amend --no-verify` (same tree, hooks had passed) and pushed with a lease before the PR existed.
- **Cleanup (Developer A: yes):** removed worktrees `.wt-ticks`, `.wt-zapdoc`, local branches `docs/frontend-ticks-g9-g11`, `docs/p17-5-zap-rescan`, folder `.wt-zap2`. The remote has no stale branches (54 with open PRs, plus the log branch and `spike/d6-rapidocr`). Delete `.wt-t14-6-check` after Phase 14 merges.
- **Ticks:** none possible now. Frontend items wait on #342, #343, #348–#353, #359, #219; backend on the Phase 14 merge and #402.

- **End of session:** no frontend activity since 09:53 UTC. Final state posted on #1 (**7562012728**).

## Session 40 — 2026-12-09 (`D:\Projects\replora`, `.wt-p14`): frontend replies, #254 ZIP fix, reviews
Developer A: "check session_log.md; check frontend replies and start implementing actions to complete work".
- **Read** #1 7543692595, 7545951636, 7546417487, 7546940671 and all new PRs (#399–#407).
- **#254 fix** (frontend's CHANGES_REQUESTED: `detect._zip` inflated `[Content_Types].xml` whole before the ZIP limits): read via `archive.open()`, cap 64 KB + 1, longer is `FILE_CORRUPT`. Test red first (bomb accepted as `xlsx`), then green; `tracemalloc` peak < 5 MB for a 64 MB bomb. Full suite `uv run pytest -q -p no:randomly`: **1 failed, 3143 passed**, 13 skipped: `test_no_temp_files` read the name `"[Content_Types].xml"` as a write mode (root cause: `x.open(...)`'s first argument was taken as the mode). Fixed the guard (only mode letters count as a mode) with a regression case, red first; guard + detection tests **183 passed**; ruff clean; drift 0; gitleaks clean. Pushed `551bea7`; reply 7551398886. (The commit message was amended with `--no-verify`: same tree as the hooked commit, message only; noted for honesty.)
- **Reviewed** #399–#407 and the 14-PR re-approval batch (remerge-diff); comment reviews on **#400** (`Etc/Unknown`) and **#407** (role by `wsId`). Approvals blocked for Claude: Developer A runs them.
- `main` still `d96c2b5` (red until #399). Log branch already contained `origin/main`.
- **Posted the status on #1 (7551625303)**, as Developer A asked: #254 fixed, review verdicts table, order from here, progress.
- **Approval commands for Developer A** (Claude can't approve), in this order:
  ```powershell
  gh pr review 399 -R kzazzco2009-hub/replora --approve -b "LGTM"
  foreach ($n in 342,372,343,348,349,350,351,352,353,359,360,369,371,388,401,402,403,404,405,406) { gh pr review $n -R kzazzco2009-hub/replora --approve -b "LGTM" }
  ```
  Check each head is still the reviewed one first (`gh pr view <n> --json headRefOid`); any push dismisses the approval.
- **Open question for Developer A:** a standing go to merge #396/#398 once their CI is green after #399 (not answered yet).
- **Developer A: "all are approved".** Checked on GitHub: **20 PRs APPROVED at the reviewed heads** (#342, #372, #343, #348–#353, #359, #360, #369, #371, #388, #401–#406). **#399 has no review** (the command did not register); Developer A asked to re-run it. Posted the approvals on #1 (**7551754364**), saying #399's approval is to follow.
- **#399 approved** by Developer A (checked: `khaledhagar APPROVED cb2073c`, CLEAN). Posted on #1 (**7551790755**): merge it first.

## Session 39 — 2026-12-08 night (`D:\Projects\replora`, `.wt-p16`, `.wt-p16b`, `.wt-ticks`): Phase 16 and P18.4 drafts, ticks, cleanup
Developer A: "go with the recommendation" (Phase 16 drafts, then the P18.4 RLS draft on local Postgres 17; not the ZIP CR or P17.1), then "after testing finish, tick everything finished on the local plan.md, remove branches not needed, check frontend replies", then "what stops G13; tick what is finished on the frontend phases; what still holds Phase 14".
- **Phase 16 drafts (never merged), stacked on #389:**
  - **#390** `171c794`: contract CR (png/jpg/webp, `FILE_IMAGE_TOO_LARGE`, 7 `OCR_*`, `LIMIT_OCR_NODES`). 3335 passed, drift 0.
  - **#391** `7c73260`: detection, 20 MP refused before decode (Pillow 13.0.0), 12 tests.
  - **#392** `8ab6f60`: `app.ocr.models` (pinned SHA-256, from RapidOCR 3.10.0's manifest; CI fetch step; production refuses to start without them) and `app.ocr.engine` (D6 setup; engine tests on 2 real stress pages with sockets blocked). 3370 passed. `python-bidi` is LGPL-3.0 (noted on the PR).
  - **#393** `efb16ea`: the `ocr` operation (EXIF upright, PDF page images size-checked before decode, 20/21 pages, 100 s, low-confidence and empty-page warnings), 10 tests.
  - **#394** `aed6fe5`: `text_lines` page/line/text/confidence, `read_scan` template (photo and scanned PDF of a real receipt to CSV, end to end), T16.2 no-image-output guard, `maxDuration` 300 s, 2 `decisions.md` rows, S‑13 wording. **3390 passed**, 13 skipped, drift 0.
- **#395** `b334377` (P18.4 draft): migration `0015` RLS on every table, API roles' grants revoked; `test_rls.py` red first; Postgres 17.12 in Docker: **3137 passed**, 12 skipped; `docs/rls_design.md` has the Supabase role and Data API steps.
- **Frontend since our 19:52 UTC posts:** no new comments on #1 (only Dependabot rebases on #377/#384). Merged by them since 30cbfed: #337, #338, #341, #344–#347, #354–#357, #361, #362, #368, Dependabot #376, #378, #380. **`main` `d96c2b5` is red:** #354 + #346 type clash in `e2e/wizard.spec.ts` (one-line frontend fix). New: #388 (not reviewed).
- **Ticks** (#396, merged into the log branch): T13.4; T9.1, T9.2, T9.3, T9.6, T9.7, T9.9, T10.3, T10.4, T10.5, T10.6, T10.9, T10.11, T11.1, T11.2, T11.4, T11.6; P11.1, P11.4, each with its evidence. Left open on purpose: listed in #396.
- **Developer A: "yes I approve G13, go ahead".** G13 ticked with a `decisions.md` row (#396 `908a990`, posted 7531064939). Phase 14: #252 → #262 marked **ready for review**. Merging `main` up the stack: dry run in `.wt-p14` found conflicts only in `codes.py` and `error-codes.json` (both sides kept), but the commit is refused by the pre-commit frontend typecheck (`main`'s red `wizard.spec.ts`); the hook is not skipped, so the merge was aborted and the branches restored to their pushed heads. It resumes once the frontend fixes `main`.
- **Reviewed #388** at `f1b4208` (Developer A: "review #388 while we wait"): checked against `workflows.py` on `main` (`_ran` 404s, the key reuse check on `(name, draft_id, run_id)`, the offer rule); `vitest` 4 files 76 passed, typecheck and lint clean; conflicts with `main` in 4 files. Comment review: approve after their `main` merge. Offered a CR to expose `workflows.run_id` (stored since `0014`, not in the API), which would replace their `localStorage` lookup.
- **#397** (Developer A: "yes build the run_id CR"): `GET /workflows?run_id=` returns the workflows saved from that run (newest first, deleted excluded, workspace-scoped); red first, 5 passed; full suite **3141 passed**, 13 skipped, drift 0; `api_contract.md` and `decisions.md` rows; label `contract-change`. `schema.d.ts` (2 lines) left out: the pre-commit hook's frontend typecheck fails on `main`; regenerate with `pnpm gen:api` and push once `main` is green. Linked from #388.
- **ZAP re-scan, #398** (Developer A: "any other steps we can finish now?"): `main` `d96c2b5`, **production build** (the `wizard.spec.ts` line fixed locally, not committed, so the build runs): **0 High**, 4 Medium, all CSP tuning (`style-src 'unsafe-inline'` accepted in S‑61; `worker-src` unset; minimal fallback CSP on `robots.txt`/`sitemap.xml`); the S‑61/S‑66 Mediums are gone. `pnpm audit`, `pip-audit`: none; semgrep `--severity ERROR` incl. bandit rules: 0 backend (242 files), 0 frontend (145). **T17.5 ticked.** P17.5/P17.6 wait for an S‑63 E2E check (frontend). Other open steps checked: P18.2 is already in code (`NullPool`, prepared statements off) and needs the Supabase pooler; P18.5 `SupabaseStorage` exists, the bucket limits are Supabase settings; the rest of P18/P19 needs the accounts. `.wt-zap2` is pruned, but one locked `.pyd` keeps the folder: delete `D:\Projects\replora\.wt-zap2` after a restart.
- **Developer A: "don't rescan again, it's finished."** Then "check all the replies of the frontend; save everything as the start of the next session; push": every frontend comment, review and review comment since 19:50 UTC was checked (#1, all PRs, GraphQL reviews): only the Dependabot rebase commands on #377/#384; nothing missed. The frontend's own log asks (FAILED-run reasons, T13.4/G13, the ZAP re-run) are all done; the older shared-workspace account-deletion gap is an owners' question (`decisions.md` 2026-11-27, revisit after G9), listed under Waiting on Developer A. Current status rewritten as the final state.
- **Full status sent to the frontend** (#1 **7532600669**), as Developer A asked. Progress on `main`: 103/143 steps (72.0 %), 100/161 tests (62.1 %), gates G0–G8 and G12; with #396/#398: 105/143 (73.4 %), 118/161 (73.3 %), plus G13; built including open PRs: 119/143 (83 %). It covers the `main` bottleneck, their steps in order (fix `main`; review #396, #398 and CR #397; merge their approved chain; #388; review #254 → #262; the S‑63 check; G9–G11 items; ZIP shape; Phase 16 copy; the P16.4 whole-page review UI) and two owner questions. Corrected before sending: the Phase 14 copy is already on `main` (`AHEAD_OF_MAIN_OPERATION_CODES`).
- **Cleanup:** removed worktrees `.wt-d6final`, `.wt-devdata`, `.wt-docs`, `.wt-ntime`, `.wt-tz`, `.wt-zap`, `.wt-p16`; deleted 10 local branches of merged PRs and 30 `pr-NNN` review checkouts. No remote branch was left over.

## Session 38 — 2026-12-08 evening (`D:\Projects\replora`, `.wt-ntime`, `.wt-tz`, `.wt-devdata`, `.wt-d6final`, `.wt-ocr`, `.wt-maincheck`): merges, every frontend ask answered
Developer A: "yes go with all steps", then "ensure that you checked all points from frontend since the last message we sent … implemented all and merged all requests and nothing is stopping his work; tick every task finished in plan.md in local directory".
- **Read #1** 7517457362 → 7528293788 (frontend, after our 7517636540): re-approval batch (19 PRs only merged `main`), #369 sign-in, local run notes + `app.dev` `.data/` crash, approvals of #364/#366/#367, legal versioned files agreed, **D6 thresholds agreed by their owner with a real-scan condition**, #370/#371, planner/AI and cookies questions, #372/#385.
- **Merged** (approved at head, CI green): #364 `a7810e4`, #366 `f1a4081`. **#367** turned DIRTY after #364 (`decisions.md`): merged `main` (`7a5023c`), both rows kept; **3133 passed**, 13 skipped, drift 0, ruff clean; pushed (re-approval needed). **#365**: merged `main` (`0ff34b2`, `decisions.md` all rows kept); **3134 passed**, drift 0; frontend typecheck OK, vitest **1403/1403**; pushed (needs approval).
- **Re-approved 19 frontend PRs** at their new heads (Claude could approve this time): each gained exactly one merge of `main`; `git show --remerge-diff` shows only `docs/frontend/session_log.md`, plus both sides kept in `safe-return-to.test.ts` (#341) and a relock (#359). #337 among them.
- **Reviewed and approved** #368 (docs), #369 (sign-in: post form, disabled until hydrated, DOM values), #371 (15 Phase 15 codes; params checked against `0e31971`), #372 (failure reasons; matches `failure_issues` on main), #385 (lazy dialogs; trade-off noted).
- **Dependabot:** all 12 approved (CI 6/6). Merged #374, #373, #381 (cryptography 51.0.1; only `Fernet` used), #382, #383, #379, #375, no conflicts. Frontend ones (#376–#378, #380, #384) left for the frontend's chain. Full suite on the combined `main`: `30cbfed`: **3130 passed**, 13 skipped, drift 0.
- **#386** (`.wt-devdata`): `app.dev` creates the SQLite folder first. Root cause reproduced: a missing folder → `alembic upgrade head` → `unable to open database file`. Red first (ImportError), 2 passed; a fresh-folder migration creates `replora.db`.
- **D6:** `measure.py` prints per-page low lines; Arabic stress pages re-run: `ar_14` 2/38 lines < 0.80, `ar_19` 1/32 → both go to review; most wrong words are in lines ≥ 0.80, so P16.4 must show the whole page; 17/40 Arabic pages have a low line (0 English). Report on `spike/d6-rapidocr` `9566aab`. **#387**: D6 row with the frontend's condition, **P16.3 ticked**.
- **Answers for the frontend:** the AI planner is off unless `OPENROUTER_MODEL` is set (unset in production), so the privacy sentence holds; what is sent when on (description, file names/types, column names/kinds, row counts; ≤ 5 sample rows only with `share_samples`), OpenRouter with `data_collection: deny`. Cookies: 4 auth + `NEXT_LOCALE` right; `theme` is localStorage; also `replora.digits`, `replora:onboarding-dismissed` (localStorage) and a sessionStorage notice key.
- **Log branch:** merged `origin/main` and #387's branch, so the local `plan.md` shows **113** ticked lines (P16.3 included).
- **Posted** the round on #1 (**7529014732**).
- **Developer A, later:** the AI planner is on at launch (posted on #1 **7529167170**, with what is sent to OpenRouter); Gmail for email; gave the operator name, country and contact address. Not posted (the repo is **public**): Developer A chose env vars, proposed on #370 (7529281743); the values go to the frontend privately.
