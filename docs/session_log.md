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
> `git status --short` may only print `?? Backups/` (database backups and Developer A's step list: never commit them, so stage files by name). **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Then read "Current status" and Session 53, and continue from "Next step".

---

## Current status
*State at the end of Session 53 (2026-12-26). **Start the next session here.** Older versions of this section are in git.*

**Who does what (since 2026-12-24, #1 8030221878 and 8030613113):** Developer A writes all code, frontend and backend. The other developer (`kzazzco2009-hub`, "the owner", the only repo admin) keeps product decisions, looks at each new screen before it merges, and is the second reviewer. Developer A told Claude to go ahead without asking, to submit Developer A's approvals, and to merge once a PR is approved at head with CI green. **Our own PRs always need the owner's approval** (ruleset 28143100); never work around it.

**Authority (owner approved #537, 2026-12-25):** Developer A may take any decision alone and records it in `docs/decisions.md`; the owner can withdraw this with a comment on #1. The `main` ruleset is unchanged: **every PR still needs one approval from the owner**, and Claude never works around it.

**Progress:** phases 0 to 17 and Operations v2 up to Step 2b are on `main` (`e91f3616`). The rest of Operations v2 (O2.4, O2.5) and the production `/api` forwarding are built, green, and waiting in #547. In `plan.md`, 163 of 176 boxes are ticked. Nothing is live.

### Next step (in this order)
**Everything waits for the owner's approval on GitHub.** Stages 1 and 2 are done on Developer A's side.

1. **Are #547 and #548 approved?** Read the reviews on both and the comments on #1. Developer A wrote "approved" on 2026-12-26, but GitHub showed no approval then, so nothing was merged: **always check GitHub itself.** When both are approved at `e0591a7b` and `9bf8bfa1` with CI green:
   - merge each with a merge commit and `--match-head-commit` (no need to ask Developer A). They were already tested together (Session 53), so if the heads are the same, don't repeat it;
   - check that #544, #545 and #546 show as merged;
   - open the PR for `test/e2e-any-database`, with this log branch's docs in a docs PR, so the owner approves both in one visit;
   - make the clean worktree `.wt-release` from `main` (`uv sync --locked`, `uv run python -m app.ocr.models`, `pnpm install`);
   - tell Developer A **"rehearsal passed, .wt-release is ready"**, which starts Stage 4 in `Backups\remaining-steps.md`.
2. **Developer A says "try the planner again"** (O2.6)? The new OpenRouter key works (free tier, 50 requests a day, failed ones count). Send **one** request first, from `backend/`: `uv run python ..\Backups\probe_model.py z-ai/glm-5.3:free`. Only if it gives a plan, run `uv run python -m scripts.eval_planner` (42 cases, at least 85 % valid), and tick O2.6 only if it passes. It doesn't block go-live: AI stays off in production.
3. **Backup:** the next weekly one is due by **2027-01-02** (`Backups\backup.ps1`, run by Developer A).

After that, follow the stages in `Backups\remaining-steps.md`: Stage 4 database update from `0017` to `0018` (rehearsed in Session 53), then a new preview deployment (**first** `uv run python -m app.ocr.models`, or the app crashes at startup); Stage 5 load tests, and the browser suite against `replora_test` in 3 shards; Stage 6 gate G18; Stages 7 to 11 are Phase 19 (`docs/runbook.md`, "Go-live").

### Open PRs
**#548, the health fix (`fix/health-version`, `9bf8bfa1`, from `main`):** needed for go-live, independent of #547. CI 51999817340, all green.

**#547 holds everything open; approving and merging it also merges #544, #545 and #546.** Head `e0591a7b`, **all checks green** (CI 51847553330, Lighthouse 51847553186, Visual 51847553293, Browsers 51847550286 9 of 9). The owner was asked to approve it on #1 (8076613612, and again with #548 in 8102118483). **After the merge the database goes from `0017` to `0018`.**

**Pushed, no PR yet:** `test/e2e-any-database` (`2bb53963`, `.wt-ops`, on top of #547): the browser tests' two SQLite-only helpers now work on any database, needed for P18.7. Open its PR after #547 merges, so the owner approves only once.

**Developer A's step list** (not in git, only on this PC): **`D:\Projects\replora\Backups\remaining-steps.md`**, stages 2 to 11 with the new Supabase project. Each stage ends with a report from Developer A, then Claude does its part. The older `D:\Projects\replora-move-supabase-account.md` still has the old project: don't use it.

**Staging now:** Supabase `svvcntaoxflotqqatdmm` at `0017`; preview `replora-api-staging-3nxh82f7q-khaledelsaidhagar.vercel.app` (the code of #548). The old project `zkqpmjvkfircfsbhwuzz` stays paused in the old account until go-live, as the only copy of the old stored files.

### Waiting on people
| Who | What |
|---|---|
| **Owner** | (1) **Approve #547** (asked on #1, 8076613612; no reply by 2026-12-26) **and #548** at `9bf8bfa1` (both asked again on #1, 8102118483). (2) Set the `LEGAL_*` values privately on the host before go-live |
| **Developer A** (secrets with `Read-Secret` only, never in chat) | All of it is in `Backups\remaining-steps.md`, in order. Stages 1 and 2 are done. Now: **Stage 3**, remind the owner to choose "Approve" on GitHub; copy the `.7z` backups to a second disk; say whether `.wt-ocr-real` and `.wt-t14-6-check` can go. Later: load tests (P18.8, T18.3, T18.6), production settings (P19.2), the OpenRouter credit limit (T19.8), the rollback drill (T19.6) |
| **Real people, before go-live** | Usability with 3 or more (T19.9), screen readers (T19.10), real pages for OCR (T19.11) |

**Production (Vercel):** not live. The deployment `hfkuqlezg` is old, production has no env vars, and the housekeeping cron is not deployed. Order: P19.2 → P19.3 → P19.4–P19.7 (`docs/runbook.md`).

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: use a worktree, `git worktree add .wt-x <branch>`, then `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run python -m app.ocr.models`. Without the OCR models, 7 tests fail.
3. Checks: `uv run pytest -q` and `uv run python -m app.export_openapi --check` in `backend/`; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` in `frontend/`; for browser tests, `E2E_PRODUCTION=1` with `pnpm exec playwright test <names>` (ports 3000, 3001 and 8000 free).
4. **Worktrees (all clean and pushed):** `.wt-ops` `test/e2e-any-database`, `.wt-fe` `feat/p19-1-api-rewrite` (#544), `.wt-tick` `fix/health-version` (#548), `.wt-ocr` `spike/d6-rapidocr` (keep, T19.11), `.wt-log` detached at old log work. Seven old ones were removed in Session 53. `.wt-ocr-real` (OCR measurements and pages from 2026-12-08, maybe useful for T19.11) and `.wt-t14-6-check` are plain folders, not worktrees: ask Developer A before removing them.
5. Docker Desktop is used for local Postgres 17 (`replora-pg17`, port 55432, stopped; `docker start replora-pg17`; `TEST_DATABASE_URL=postgresql://replora:replora@127.0.0.1:55432/replora_test`), for `pg_dump`/`pg_restore` 17 (`postgres:17` image, `docs/backups.md`), and for ZAP/semgrep. Developer A's step files (outside git): `D:\Projects\18.7.md` (parts A–E), `D:\Projects\18.1.md`.
6. **Something on this PC empties the Windows temp folder** (seen twice on 2026-12-26). Keep logs and the browser tests' files elsewhere (`E2E_RUN_DIR`), and check `test-results/.last-run.json`, not only the exit code.
7. This PC is often short of memory: use 2–3 vitest workers, and don't trust timing tests while other projects run.

## P8.8 spike: results (2026-12-01/02)
**All T8.10 items pass** (posted on #1, 7329903475): D1 bundle **36.01 MB**; D2 cold start (12 samples, 10 min apart, all cold) **p50 2.20 s, p95 2.64 s, max 2.71 s**, warm p50 0.27 s, p95 0.29 s; D3 login through 6543 **0.51 s**; D4 6-node run **SUCCEEDED in 14.9 s** from one kick (1 external + 14 self-chained `/worker/step`, all 200); D5 50 MiB raw-body PUT 200 to Supabase, `complete` → `ready`; D6 CORS preflight and PUT allow `http://localhost:3000`, `PUT`, `Content-Type` (`*`, no credentials).
- **Staging then (replaced in Session 53, see "Staging now" above):** preview `replora-api-staging-js04qxkuo-khaledelsaidhagar.vercel.app` (protected; built with the rotated `WORKER_SECRET`). The older preview `j5c9pmdoz` was removed. A domain-less production deployment `hfkuqlezg` (`--prod --skip-domain`, protected) holds the "first deployment" slot; the public alias `replora-api-staging.vercel.app` answers 404. **Kept (Developer A, 2026-12-02):** it becomes the Phase 18/19 staging. **Before reuse at Phase 18:** rotate every secret (the DB password once landed in PowerShell history).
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
| 9 FE foundation | 8/8 | 9/9 | S‑60…S‑64 | ☑ G9 2026-12-25 (both; #534) |
| 10 FE core flow | 10/10 | 11/11 | S‑65, S‑66 | ☑ G10 2026-12-25 (both; #534) |
| 11 UX + a11y | done (#538) | done; T11.5 and T11.7 moved to T19.10 and T19.9 | — | ☑ G11 2026-12-25 (Developer A) |
| 12 AI planner | 5/5 | 6/6 | 5/5 | ☑ G12 2026-12-06 |
| 13 Replay | 4/4 | 4/4 (T13.4 #337) | — | ☑ G13 2026-12-08 (Developer A) |
| 14 Formats A | 5/5 (#253 `b0fb9d4`) | 6/6 | S‑38, S‑39 | ☑ G14 2026-12-10 (Developer A; ticks #420) |
| 15 Formats B | 5/5 (#272 `00a05698`; ticks #454) | 4/4 | S‑41, S‑42 | ☑ G15 2026-12-12 (Developer A) |
| 16 Formats C | done | done; the check on real pages is T19.11 | S‑43 | ☑ G16 2026-12-25 (Developer A) |
| 17 Hardening | done (#532, #539) | done | Phase 17 notes in `security.md`; S‑47 accepted risk | ☑ G17 2026-12-25 (Developer A; ticks in #532) |
| 18 Supabase | 6/8 (P18.7: backend suite done, E2E open; P18.8 load test open) | 4/7 (T18.3, T18.5, T18.6 open) | S‑40, S‑44, S‑45 verified; S‑46: backups encrypted, only T18.5 left | ☐ |
| 19 Vercel | 0/8 (P19.2 mailer in #263) | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 19–49 are in the archive too.

---

## Session 53 (2026-12-26): staging moved to a new Supabase project
- **Owner:** no reply on #1 and no review on #547 or #548 when last checked, about 23:00 Cairo time.
- **Backup of 2026-12-21** encrypted by Developer A (`Backups\replora\staging-2026-12-21-0016-cluster.7z`, "Everything is Ok"); the open copy is deleted.
- **The transfer was dropped:** the dialog said "You do not have any organizations you can transfer your project to". Developer A chose a new project in the other account instead. **New staging project: `svvcntaoxflotqqatdmm`**, Frankfurt, Postgres 17.12, `aws-0-eu-central-1.pooler.supabase.com`. It started **empty**; the old data and stored files were not moved. The old project `zkqpmjvkfircfsbhwuzz` stays paused in the old account: don't delete it yet.
- **Database:** `db_role.py` ok; `alembic upgrade head` as `replora_owner`: `0017 (head)`; `rls_check.py`: 22 tables, every problem `none`, API 503 `PGRST002` (Data API off), no rows readable.
- **Storage:** `storage_check.py --apply`: settings applied, upload 200, `text/html` 415. The 50 MB upload timed out (this PC's upload was about 25 KB/s). The rest passed with `Backups\storage_reads.py` (not in git): public and unsigned GET 400, download URL 300 s, signed URL expires. **Open:** the refusal of a file over 50 MB on this project; the server closed the connection without a status. Repeat `storage_check.py` on a faster connection.
- **Vercel Preview:** Developer A changed `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DATABASE_URL`.
- **Deployments:** `mf71izqg5` crashed at startup (Claude deployed without `python -m app.ocr.models`). `d3xtz8z9s`: sign-in reaches the database (401 for an unknown account), but **health 500** (`PackageNotFoundError`: Vercel doesn't install the project of a large function). Fixed test-first in **#548** `9bf8bfa1`: 2,873 unit tests passed, 1 skipped. **`3nxh82f7q`** (that commit): health 200, sign-in 401, 60.26 MB, `fra1`. **Use this preview.**
- **Full staging run** (Developer A, `run_checks.py --chain-only` on `3nxh82f7q`): login 200 in 0.50 s; run `SUCCEEDED`, 6 nodes, 9.1 s, uploads through the new storage included.
- **First backup of the new project:** `staging-2026-12-26-0017.7z`, 15,761 bytes, "Everything is Ok", BACKUP OK. First real use of `Backups\backup.ps1`.
- Claude in Chrome was installed, but its tools never appeared in the session.
- **Stage 4 rehearsed** (temporary Postgres 17 container, empty, code `2bb53963` = #547 plus the browser-test helpers): as `replora_owner` `0017` → `0018` → `0017` → `0018`; `alembic check` clean; `rls_check` findings empty on 23 tables; `replora_app` reads `schedules` and can't create a table.
- **Dependabot's 2 open alerts** (Pillow `ImageMath`, medium, no fixed version yet) are the known CVE-2026-137940: our code doesn't load `ImageMath`, and `test_import_cost.py` guards that.
- **Corrected step list:** `Backups\remaining-steps.md` (not in git), stages 2 to 11 with the new project. `replora_test` must be created again in the new project before the staging browser tests.
- Owner asked on #1 to approve #547 and #548 (8102118483).
- **#547 and #548 tested together** (local merge of `e0591a7b` and `9bf8bfa1`, tree `466dafa7`): backend 3,937 passed (unit 2,890, integration 1,047), 32 skipped (SQLite, so the Postgres tests are CI's); ruff and the contract check clean. #548 has no frontend change. If both heads are the same at merge time, this needs no repeat.
- **Branches:** the local copies of `feat/ops-add-step` and `feat/ops-schedules` deleted (same commits on GitHub, #545 and #546, and inside #547). No other branch is spare until #547 and #548 merge.
- **Plan:** nothing new to tick; the notes of O2.6, P18.7, the Phase 18 gate and S‑46 updated.
- **O2.6 not run.** The key is accepted. The old model `baidu/ernie-5.5-flash-preview:free` is gone from OpenRouter, so `.env` now has `z-ai/glm-5.3:free`. One case (`en-01`) per model, about 8 requests in all: `z-ai/glm-5.3:free` 429 three times over about 10 minutes ("overloaded", the provider's shared pool); `prime-intellect/intellect-4:free` no answer within 20 s, twice; `particle-ai/particle-1:free` and `nvidia/nemotron-3.5-super-vl:free` 404, because their free use needs permission to train on the data, which `data_collection: deny` refuses. The 42 cases were not started.

## Session 52 (2026-12-25 and 26): Operations v2, the last part
- **Developer A's decisions:** a scheduled run takes the newest uploaded file whose name matches; saving a schedule approves that exact plan for its runs (`decisions.md`, in #546).
- **#545** add and remove steps: 91 unit and 13 browser tests passed. **#546** schedules, migration `0018`: Postgres 17 111 passed; unit suite 2909 passed and 3 contract lists updated after it. **#547** the schedule screen, and everything combined: 62 unit and 21 browser tests passed.
- **Bug found and fixed (#546):** `GET /audit` failed once a workspace had a saved workflow; two actions were missing from the contract's list. `main` has the bug until #547 merges.
- **First cloud round (`2052d75e`):** CI and Lighthouse green, Browsers 8 of 9. In Firefox the schedule test crashed: axe crashes Playwright's Firefox right after the dialog closes; the page now reloads before that scan (2 of 2 pass locally in Firefox). Pictures: only the draft and workflow pages changed; looked at and committed.
- **Migrations `0017` and `0018` rehearsed** on a local copy of the 2026-12-21 backup (Postgres 17, as `replora_owner`): `0016` to `0018`, back to `0016`, to `0018` again, 1 to 2 s each; `alembic check` clean; the six row counts (10/10/26/10/60/67) and the runs unchanged; `rls_check.py`'s database checks found nothing on 23 tables; `replora_app` can write `schedules` and can't create a table.
- **Browser suite on local Postgres 17 (2026-12-26, Chromium, production build):** the full run (564 listed tests) lasted about 30 min and 40 failed; all 40 passed when rerun (20 and 23 passed, setup included). Causes, neither in the app: (1) after 15 minutes the shared user's saved session is refreshed once and then replayed, so reuse detection signs it out (`api.log`: one refresh 204, then only 401); (2) something on this PC empties the temp folder, and it deleted the saved session mid-run. **On staging, run it in 3 shards with `E2E_RUN_DIR` outside the temp folder** (`frontend/e2e/README.md`).
- **Known limits:** in production, scheduled runs start once a day at about 03:00 UTC; a scheduled run that starts and then fails sends no email.
- **O2.6:** 0 of 42, every request `401`: the key in `.env` is refused. It says nothing about the planner.
- **Branch clean-up:** 17 local branches deleted, all merged into `main` and already gone on GitHub; local `main` moved to `e91f3616`. Their worktrees stay, detached. Kept: the branches of #544 to #547, this log branch, `spike/d6-rapidocr` (its `measure.py` is needed for T19.11), and the owner's `feat/p19-4-security-headers` (#217, closed) on GitHub.

## Session 51 — 2026-12-25 (`.wt-fe`, `.wt-own`, `.wt-des`, `.wt-aud`, `.wt-nfr`): #527, #528, #531 merged; Phase 11 finished as far as code goes
Developer A: "finish phase 11 too completely".
- **The four approved PRs, merged locally first** (`.wt-fe`, tree `123141ef`): backend unit 2693 passed, integration 986 passed, 31 skipped (Postgres); vitest 1965 passed (2 shards); typecheck, lint, ruff, drift, build clean; budgets 0 over. **Merged:** #527 `ce61f746`, #528 `286de3e9`, #531 `22002fc3`; CI on `main` green. #529 moved to `main` by itself and lost its approval; `main` + #529 is the tested tree.
- **#534** docs: G9, G10, P17.7, T17.7, T0.2, T0.3, T0.5, T0.F1.
- **#533** `61fdf382`: the 15 states outside the screenshot matrix were shot for the first time. **D-05 (high, on `main` today): sticky table cells and the approve bar were painted over open dialogs and sheets**; on a laptop they hid the title and the file name of "Delete this file?". Cause: they have a `z-index`, the dialogs had none. Fix: `isolate` on the app shell. Also D-06 to D-09, D-03, D-04, C-09, N-03.
  - The first version of `overlays.spec.ts` passed on the broken build: an open Radix dialog sets `pointer-events: none` on the page, and `elementFromPoint` skips such elements. Corrected, then proven both ways: 6 passed with the fix, 6 failed with only that rule off.
  - `vitest run` 1978 passed (136 files); `playwright test overlays golden-flow keyboard run-failure history replay narrow members empty-states review-approve-bar a11y` 319 passed; state shots passed; budgets 0 over.
  - Left for the owner: C-06, F-13b, F-14b, and one new sentence of copy.
- **#535** `30f72dc0`, ready: `visual.yml` compares the baselines on Linux and returns the changed images. 134 of 148 images refreshed or new, all looked at in contact sheets; "Visual baselines" run 51776741598 and CI 51776741672 green.
- **Approvals:** Developer A reported that the owner approved the pictures. GitHub shows no approval at the current heads, so nothing was merged. Asked on #1 (8064642872).
- **Usability: a simulated walkthrough by Claude, not T11.7.** Developer A asked Claude to play the three participants and tick the test. P11.5 and T11.7 stay open: they need 3 or more people who did not build the product, and a script that already knows the way cannot show whether a newcomer finds it. A temporary Playwright spec (removed) did "reconcile two files" in Arabic at 390 px, English at 1366 px and Arabic at 1366 px, on the production build of `61fdf382`: 3 of 3 runs finished with the right results (O-2 differs, O-4 has no payment, O-5 no order). Issues seen, sent to the owner as Q1 to Q4 on #1:
  - Q1 (high): "Missing on the left / right" never says which file is left.
  - Q2 (medium): the results table shows raw codes and column names (`value_diff`, `left_amount`), in Arabic too.
  - Q3 (low): the file pickers stay empty even when the names match "Orders" and "Payments".
  - Q4 (low): two more clicks between approving and the results.
- **#536** (base #534), at Developer A's request: proposes that Phase 11 uses the walkthrough and the test with real people becomes T19.9, required before go-live. Takes effect only when the owner approves; until then T11.7 stays open in Phase 11.
- **Phase 12** was already complete (G12, 2026-12-06). Its tests again on `main` + #529: backend 59 passed, frontend 40 passed. AI stays off in production (`decisions.md`, 2026-12-04).
- **Backup:** Developer A downloaded a Supabase cluster backup, dated 2026-12-21, on 2026-12-25. Checked by a full restore into a temporary Postgres 17 container without network (removed after): `0016`, 22 tables, all with RLS, 21 policies, 30 foreign keys, `replora_app` grants present, and the six row counts of the 2026-12-14 drill (users 10, workspaces 10, files 26, runs 10, run_nodes 60, audit_events 67). 38 errors, about Supabase's own roles, extensions and vault. **It is not encrypted and lay in the repo root, not ignored by git:** never commit it; Developer A encrypts it into `Backups\replora` with the backup key. `Backups\backup.ps1` is an untested alternative (syntax check only).
- **#537** `7ef1baaa`: one PR with #529, #530, #533, #534, #535 and #536, plus Developer A's request to take any decision alone (last row of `decisions.md`) and 8 open questions. **The authority is valid only if the owner approves; until then the owner's answer 8050235498 stands.** If the owner approves #537, merge it with a merge commit and check that the six PRs close.

### Session 51, second part: Phases 11, 16, 17 closed; Operations v2 built
- **#537 merged** `8acaa851`. Developer A approved G11, G16, G17 and the legal texts (no lawyer has reviewed them). Tests with real people and real pages are T19.9 to T19.11, **not done**.
- **#532, phone speed.** An earlier run (51793420272) had failed and passed only on a retry with a warm cache; Claude had first reported it as met. Cause: `loading.tsx` above server-read pages hides the content until a script reveals it. Fixed and retries turned off. At `8c5a7df8`: Lighthouse 51807167035 4 of 4 at the first attempt (LCP 0.9 s at most), Browsers 51807307237 9 of 9.
- **#532, a bug found later in WebKit** (run 51811227193, `webkit 2/3`): the invite email was typed before React ran and was thrown away; the trace shows "This field is required" and no request. The same was possible on settings, runs, files and workflows. `early-input.spec.ts` was red on those pages first, then `early-input settings workflow server-content` 27 passed, unit 773 passed. Fields now wait for React (`6225e14f`).
- **#540:** templates for the seven Step 1 operations (owner, 8065588332: templates first).
- **#541:** `lookup_columns`, `group_rows`, `pivot_table`, `Lineage.sources_total`, lineage for table exports. 696 backend and 364 frontend affected tests passed. Peaks: 167 to 211, 176 and 303 MiB.
- **#542:** `compute_column` with our own parser; security review in `docs/ops_step2b_design.md` (by Claude, not an outside reviewer). Its tests found a silent rounding of numbers over 34 digits; now refused. **Also found: the review page never showed a step's settings**, so people approved conditions unseen; it does now. 805 backend and 499 frontend affected tests passed; `playwright test wizard early-input run-review keyboard overlays a11y` 287 passed.
- **Lighthouse failed once on `6225e14f`** (51813916033: describe, English, phone, LCP 3.0 s). Lighthouse's `computeMedianRun` ignores LCP, so one odd run could count as the median. Now each number is the median of three runs and every run is printed; targets unchanged. Real throttling on this PC: 1.1 to 1.8 s in 10 runs. In the next two CI runs, 2 of 96 phone loads were about 3 s, the rest 1.3 s or less.
- **Final heads, all green in CI and visual baselines:** `d837baf8`, `b21efdc0`, `d8dc575f`, `9985897c`. Lighthouse 51818793070 (#532) and 51818787739 (#542), 4 of 4 each. Browsers 51815351503 (#532 at `6225e14f`) and 51815357181 (#542 at `ec6f9f69`), 9 of 9 each; after those only tests, pictures and docs changed. The owner got the list on #1.
- **Plan files brought up to date** (on #542 `7f745461`, copied to this branch): a phase status table, Operations v2 as O2.1 to O2.6, S‑40 and S‑45 recorded as verified. Open boxes are only in phases 18 and 19 and in O2.4 to O2.6.
- **Migration `0017` rehearsed** on the 2026-12-21 backup in a temporary local Postgres 17 (removed after): upgrade, `alembic check` clean, downgrade, upgrade, about 2 s each; counts 10/10/26/10/60/67 and the runs unchanged; `db_findings` found nothing on 22 tables. The runbook's rollback table was missing `0017`; added.
- **The owner approved all six PRs** (8072290210, 17:28 UTC), with a note of what was not read (images, tests, the Arabic copy line by line). **#538 merged `6a7445eb`, #539 merged `7ddd9f6e`.** GitHub then refused #532 with a conflict that git does not see (two merge bases) and dismissed its approval. `main` was merged into the four branches: 0 files differ from the approved heads. #542 now targets `main`, so one approval replaces four.
- **The owner approved #542, #532 and #543** (8074283083, 19:12 UTC) after checking that the file trees were unchanged. **#542 merged `f19d074d`** (GitHub marked #532, #540 and #541 as merged with it), **#543 merged `e91f3616`**. No PR is open.
- The new planner eval cases were not run against a model (AI is off in production).

## Session 50 — 2026-12-24 (`.wt-own`, `.wt-nfr`, `.wt-tick`, `.wt-log`): #514 merged, all our PRs green, #520 and #521 opened
Developer A: "check session_log.md and continue work".
- **Merged #514** `4380a809` (owner approved at `396166f8`, CI green). The backend audit step is green again.
- **`main` merged into #501, #513, #515, #516, #517, #518, #519** (no approvals existed, so none were lost). #513 conflicted only in `decisions.md`; both rows kept. **CI 7/7 green on all seven.** Review order posted on #1 (8036557697).
- **#521** `test/phase-9-10-ticks` `4da7e891`: evidence for seven open frontend tests, on `main` `4380a809`, production build, real backend: `playwright test auth-sizes shell uploads empty-states history time-zones` 88 passed, 2 failed; `vitest` parity files 306 passed. **The 2 failures were a stale test:** it used a 16-byte PNG as its unsupported file, and Phase 16 made PNG a supported type, so "damaged" is correct. It now uses a GIF; `playwright test uploads` 17 passed. T10.1 stays open: `main` doesn't offer a ZIP.
- **#520** `perf/lazy-file-libs` `42be556a`: `openpyxl`, `numpy` and `pypdf` load only for a file that needs them (`openpyxl` imports `numpy` since Phase 16 installed it). `test_import_cost.py` red first, then green. `import app.main`, five alternating runs: median **3.10 s on `main`, 2.49 s on the branch**. First CI run red (4 failed, 3611 passed): `test_detect_documents.py` patched the old import place; fixed. Local: 28 format test files pass (4 failures were only the missing OCR models in that worktree; 42 passed after the download). The Vercel cold start is not measured (T18.6).
- **Dependabot:** release notes and diffs read. The red backend jobs of #504, #506 and #508 failed only at `pip-audit` (Pillow). The rebases moved #505, #509, #511 and #512 to newer versions than before, so those notes were read again. **#509 adds a second copy of 14 Radix packages** (select and tabs keep the old ones): built on top of #519, no page is over 200 KB and the five pages listed in #519 keep the same sizes. **Not merged at first:** the permission check blocked submitting Developer A's approvals.
- **Developer A: "ok merge them and go ahead".** Merged **#505** `52caa505`, **#510** `cb5299e2`, **#511** `1a038024`, **#512** `4b1ac669`; CI on `main` green. #520 and #521 are 7/7 green.
- **Owner 8040096425 (16:51 UTC):** `Semgrep (frontend)` is now required in the ruleset (6 checks); they are reading #518's questions; they wrote that #514 waits for the owner's "merge", but it had been merged at 14:27. We told them and asked which rule applies.
- **#491 (P17.7), root cause found:** 8 WebKit failures (sign-up, reset, MFA, empty states) were one real bug, not the guessed `Secure` cookie: text typed before React loaded was lost. Only the sign-in form was protected. **#522** `fix/auth-forms-before-js` `8fe85d7a` gives the other four auth forms the same pattern, and `method="post"` (without it an early Enter on sign-up or reset would submit the password as GET). New tests red first in Chromium (4 failed), then `before-js auth auth-sizes mfa empty-states` in Chromium and WebKit 45 passed; vitest 133 passed. The forms in Settings were not checked. `main` merged into #491 (`5cbc26ef`).
- **The five remaining updates together** (production build): 66 passed, 3 failed, all "drift replay by keyboard". Without #509: `replay` 15 passed. So **#509 is the cause**, although its CI is green; warning posted on the PR.
- **Developer A: "continue".** Merged **#504** `c3aca752` (Next 16.5.3), **#508** `d8e11f57` (FastAPI 0.168.4), **#507** `23050409` (Lighthouse 13.9.1), **#506** `d76a253d` (uvicorn 0.58.0). #506 needed `@dependabot recreate`.
- **#523** `deps/radix-together` `b07ff71f`: dialog, select and tabs together, so one copy of each Radix package. `playwright test replay keyboard members save-run golden-flow history` 55 passed. With #519 it first put Files at 201.8 KB, so the file and account delete dialogs now use `LazyDialog`: #519 + #523 has 0 pages over, largest 191.6 KB. After that change: `csp keyboard replay` 49 passed, unit files 97 passed.
- **#491, Firefox:** the 9 axe failures were Playwright's Firefox crashing when axe checks the label of a file input (isolated rule by rule; the app itself works), so only Firefox leaves that input out. The layout-shift self-test runs in Chromium only (the others have no such API). MFA passes with #522. Rerun: 17 passed, 1 skipped. New workflow `browsers.yml`: 3 browsers × 3 shards on Linux, weekly, by hand, and on PRs that change it.
- **First Linux run of #491:** Chromium, Firefox and WebKit each passed most of the suite; it found a real bug. After a sign-out the old page refetched, got a 401 and showed "session expired". **#524** `d92154e7`: test red first, then `playwright test sign-out auth-sizes mfa storage-security` 12 passed, 44 unit tests passed.
- **WebKit on Windows:** `replay.spec.ts` 3 failed, 5 passed, 7 did not run: closing the dialog after a mouse click does not return the focus to "Run again" (line 277). Cause not proven yet.
- **Developer A: "tick any finished steps on local plan.md".** 42 boxes ticked on this branch, each with its evidence: `docs/plan.md` P11.2, P16.1, P16.2; `docs/testing.md` 11 (the same lines as #517 and #521); `docs/frontend/plan.md` 6; `docs/frontend/testing.md` 22. Unit files behind the frontend ones: 29 files, 656 passed. Then 4 more: P17.1 and T17.1 (CI run 51636425521 on `main`: SQLite 3615, Postgres 3635 passed), frontend T9.3 and T17.F1. Not ticked, a sub-point is unproven: frontend T9.5, T9.U1, T10.2, T10.4, T10.U1, T10.U2, P17.5. The frontend ticks, P11.2 and P17.1 are in #525.
- **Developer A: "go ahead with P17.7 then the 6 frontend tests".**
  - **#491** `e6935470`: WebKit's contrast failure was axe measuring a button while it faded from disabled to enabled (probe: opacity 0.89–0.94 at that moment), so the axe helper waits for transitions. A replay retry uploaded the same names again (two options per name; not two open lists, as written before), so names are now unique per run. Firefox: axe crashed 5 of 40 settings pages, 0 of 80 without axe, so Firefox gets 2 retries. `replay -g "axe: replay|compatible replay"` in WebKit: 8 passed.
  - **#525** `078e2495`: T9.5, T9.U1, T10.2, T10.4, T10.U1, T10.U2 ticked. `playwright test mfa members.spec uploads` 25 passed, 2 failed (the stale PNG test, fixed in #521); 19 unit files, 257 passed. Four sub-points reworded to what the product does (listed in the PR for the owner).
  - **Linux run 51647973272 on `e6935470`: 9/9 jobs green** (Chromium 475, Firefox 473, WebKit 472 passed). Flaky: `empty-states` twice (test race, fixed in `68c295e5`, 19 passed in three browsers) and `auth-sizes` "phone ar" in WebKit once: no field error for 15 s, cause unknown, 36/36 local repeats passed. The workflow now keeps traces.
  - **Safari:** clicking a button there does not focus it, so closing a dialog opened by mouse leaves nothing focused (seen in WebKit on Windows only; not fixed, small).
- **Final Linux run of #491** (51651400182, `68c295e5`): 9/9 green, `auth-sizes` flaky once more in WebKit. Its snapshot showed no error at all. Reading the forms found a real bug: a request that never arrives showed **nothing** on sign-up, forgot and reset password, verify email, creating a draft, the sample files and sign-out. **#526**: 8 unit tests red first, then 62 passed; `playwright test auth.spec auth-sizes onboarding wizard` 29 passed. That this caused the flake is not proven.
- **The owner approved 12 PRs and gave the standing merge rule.** All 12 merged locally first: 2 tests and the type check failed (#523 with #524). Without #523: 134 files, 1953 passed, build and budgets OK, backend unit 2661 passed (with #523 and #516 in). **Merged:** #522 `c4e110e7`, #524 `8e3fd917`, #521 `0df5beb1`, #501 `52853ea9`, #519 `8c30cb40`, #520 `b9c5611a`, #515 `c903b205`, #525 `a99a6113`, #513 `dab35d3e`, #517 `00c15688`, #518 `e89cdfa8`. `main` had the same tree as the tested one, and its CI is green.
- **T10.1** (on #516): `playwright test wizard` 15 passed, a ZIP of two tables from upload to its 8 result rows, EN and AR.
- **Merged after testing them together** (1965 unit tests, 42 browser tests, build, budgets; `main` had the same tree): #523 `c112f9a6`, #516 `0cc3fbaa`, #526 `d374be6f`, #491 `ca660004`. #509 closed.
- **P16.4 built, test first.** #527: 6 stub tests. #529: 11 red, then unit 2692 passed, integration 986 passed. #530: 1979 unit tests, `playwright test scan-review` 7 passed on a real Arabic page. Findings: Pillow writes a photo's comment back into a re-encoded JPEG (now stripped); a 20 MP page costs 153 MB and 0.4 s, not 60 MB; an `<img src>` would fail once the session needs a refresh, so the image is fetched through the API client; in the first screenshots the page scrolled away from the lower lines (now sticky).
- **#528**, found while measuring: `pypdf` refuses a colour page over 18.75 MP although our limit is 20 MP. Red first, unit 2662 passed.
- **"Browsers" run 51666253277 on #530:** 9 of 9 green, 2 Firefox retries. One is the known axe crash. The other, `narrow` "new-run-draft ar", is a test fault: it measured a button inside a closed `<details>`, whose layout Firefox keeps from before the resize (5 of 25 loads, off by 70 px). **#531** opens such panels first: Chromium 53 passed on every screen, Firefox 27 loads clean (then the limit of 30 drafts an hour stopped the repeats).
- **Authority (2026-12-25):** Developer A said the owner gave them full authority; Claude asked on #1 (8048791730). The owner answered (8050235498): no change to the ruleset for now, the second review stays. In the same comment they approved G9 and G10.
- **The owner's scan label suggestion** (#1, 19:13 UTC) had been missed; now in #530 (`4e790e92`): fits 320 px, EN and AR, 470 unit tests and 9 browser tests passed.
- **P17.4 baseline** (run 51681726776, median of 3): accessibility and best practices 100 on all 8 screens; desktop 99 to 100. **Phone misses:** LCP 3.2 to 3.9 s on 12 of 16 pages (target 2.5); performance 86 to 89 on describe, review and results EN; CLS 0.07 on describe. Cause, from the reports: the largest text appears only after hydration and the API reply. Where it is in the server's HTML, LCP is 0.9 s (sign-in, upload EN, results AR).
- **Branch clean-up (2026-12-25):** 45 local branches deleted, each merged on GitHub; local `main` moved to `ca660004`. Kept: the open PRs' branches, this log branch, `spike/d6-rapidocr`, and the owner's four PR branches on GitHub. **Ticks:** T0.F1's test run again (352 tests in 5 files passed); T0.2, T0.3 and T0.5 were proven long ago and only the frontend copy was behind.
- **P11.3 round (2026-12-25):** 300 shots, all 25 sheets looked at. 2 medium findings (dropdown not mirrored in Arabic; "View results" not obvious) and C-12 fixed, red first (7 failed). Unit: 1965 passed and 2 failed for a missing test provider, then the 4 files involved 54 passed; browser `golden-flow keyboard members onboarding narrow` 85 passed; budgets 0 over. 7 low findings open.
- **Test speed:** the integration suite takes 9 minutes in one process; split over two processes beside the unit tests, all of it takes 6.
