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
> `git status --short` must print nothing. **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Worktrees: see step 4 of "Resume on any machine" below. Remove any you don't need with `git worktree remove <dir>`. Then read "Current status" and Session 34, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8 done. 12 done (G12 2026-12-06). 13: backend merged** (#246 → #251), **frontend P13.4 merged** (#290, #294–#299, `ac11680`); G13 waits for T13.4 (frontend e2e) and #322. **14: backend done** in drafts #252 → #262 (after G13; #301 is a prerequisite). **15: backend done** in drafts #272 → #281 (after G14). **17:** P17.2 done (#266), P17.3 done, P17.5/P17.6 under way (#303 merged, #305 open). **Progress:** `plan.md` on `main` **101/143** (71%; backend 71/95 = 75%, 85% with the Phase 14–15 drafts; frontend 19/29 = 66%; shared 11/19). |
| Last full run | Session 35: #330 `f7572f1` **2985 passed**, 13 skipped; #328 `135bf6d` 2985 passed. T17.4 on Postgres 17.12: 30 queries, 0 seq scans. |
| `main` | `c87b70f` (Session 35 merged #263, #270, #266, #300, #302–#304, #306, #316, #307, then #301 `c489560`, #305 `47676ec`, #322 `c87b70f`). |
| Open PRs (backend) | **Need the frontend's review** (independent): #323 `560629e` (P17.5 checklist), #327 `dfdee11` (S‑13 no temp files), #328 `135bf6d` (T17.6 chaos + event fix), #329 `a4439b4` (T17.4 EXPLAIN, ticks T17.4), #330 `f7572f1` (local worker survives errors), #331 (D6 OCR proposal, docs; owner decision). Drafts: #252–#262 (14), #272–#281 (15). |
| Waiting on Developer A | 1) **Approve frontend #317–#321** (reviewed, no findings; one nit on #320): `foreach($n in 317,318,319,320,321){ gh pr review $n -R kzazzco2009-hub/replora --approve -b reviewed }`. 2) Legal review of #218/#219. 3) Rotate staging secrets before Phase 18. |
| Waiting on frontend | Review #323, #327–#330 (#1 7463472495); answer the **`RUN_CRASHED` CR proposal** (#1 7463228656) and **D6** (#331); **S‑05** admin decision; drop `AHEAD_OF_MAIN_RUN_CODES` (#305 merged); T13.4 for G13. **Review window:** 21:00 Cairo (19:00 UTC) daily. |
| Next step | 1) Read #1 and the reviews. 2) Merge #323, #327–#330 once each is approved at head with CI green (Developer A's Session 35 go). 3) If the frontend agrees, build `RUN_CRASHED` (crash-loop guard; TDD; `contract-change`) → closes T17.6. 4) When T13.4 is in: report G13, ask Developer A. 5) D6 decided by both owners (#331 records it with S‑05). Spike passed locally and on a Vercel preview (`spike/d6-rapidocr` `8a53009`, report section 5): 4–5 s per page, 921 MiB peak, bundle 53.41 MB. The preview deployment was removed by Developer A (404 since). Left: real scanned samples. 6) Phase 14 after G13. |
| Blockers | None on the backend. G13 waits for the frontend's T13.4. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: `git switch main; git pull --ff-only` (Phase 14 stack top `feat/p14-9-pipelines` in `.wt-p14`; Phase 15 top `feat/p15-7-pipelines` in `.wt-p15`). `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (after the Session 34 reply).
4. Worktrees (all clean, all pushed; one per open PR): `.wt-audit` #323, `.wt-notemp` #327, `.wt-chaos` #328, `.wt-explain` #329, `.wt-loop` #330, `.wt-d6` #331, `.wt-ocr` spike/d6-rapidocr (keep), `.wt-crash` #333, `.wt-title` #334, `.wt-zap` #335, `.wt-p14` (Phase 14 top #262), `.wt-p15` (Phase 15 top #281). On another machine, recreate one with `git worktree add .wt-x <branch>`.
5. Merge once approved at head with CI green: #323, #327, #328, #329, #330 (independent). Then G13 (frontend T13.4) → mark #252 → #262 ready → merge → G14 → #272 → #281.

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
| 9 FE foundation | 5/8 + P9.7 in #256 | 0/9 | 0/5 | ☐ |
| 10 FE core flow | 0/10 + P10.1, P10.4, P10.5 in #256 | 0/11 | 0/2 | ☐ |
| 11 UX + a11y | 0/5 | 1/7 | — | ☐ |
| 12 AI planner | 5/5 | 6/6 | 5/5 | ☑ G12 2026-12-06 |
| 13 Replay | 3/4 on `main` + P13.4 in #322 | 3/4 (T13.4 frontend e2e) | — | ☐ |
| 14 Formats A | 5/5 written (drafts #252–#262) | T14.1–T14.6 tested (Excel + LibreOffice) | S‑38, S‑39 tested | ☐ |
| 15 Formats B | 0/5 | 0/4 | 0/2 | ☐ |
| 16 Formats C | 0/4 | 0/4 | 0/1 | ☐ |
| 17 Hardening | P17.2, P17.3 ticked; P17.5 backend part (#265, #303); #305 open | T17.2 done | Phase 17 notes in `security.md` | ☐ |
| 18 Supabase | 0/8 | 0/7 | 0/4 | ☐ |
| 19 Vercel | 0/8 (P19.2 mailer in #263) | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 19–31 are in the archive too.

---

## Session 35 — 2026-12-06 (`D:\Projects\replora`, `.wt-warn`, `.wt-watch`, `.wt-verify`, `.wt-ticks3`): backend merges, ticks, frontend batch reviewed
Developer A: "ok complete and start merging PR, check what is sent from frontend from the last message we send".
- **Read #1:** the frontend merged all 16 of their PRs (`main` `92b6f14`, 7461521648), asked to tick P13.4 and P10.3, and lined up #317–#321 for the 21:00 window (7461785825).
- **Merged** (merge commits, `--match-head-commit`, each approved at head, CI green): #263 `e1c991a`, #270 `66854e5`, #266 `25294f8`, #300 `5370744`, #302 `82cd365`, #303 `b6a9cfc`, #304 `f7414dc`, #306 `43ae303`, #316 `19824bd`, #307 `e8a0455`. #270, #316, #307 retargeted to `main` and kept their approvals.
- **Out of order:** #301 became DIRTY after #300 (`decisions.md`: main's G12 row and #301's CR row, both kept), and #305 after #303 (`security.md`: main's IDOR line plus #305's time-limit line). Neither conflicts with #302–#307, so those merged first. Then both got the final `main`: #301 `efc08c6`, #305 `4beb572`. Verified on the combined tree (`.wt-verify`, removed): **2982 passed**, 13 skipped, ruff clean, `export_openapi --check` exit 0 on #301, #305 and combined (both touch `openapi.json`/contracts); gitleaks clean. Pushed; approvals dismissed, so re-approval was requested on #1 (7462518131).
- **#322** (`3c668f8`): ticks P10.3 (#293 `c8d52e0`) and P13.4 (#290, #294–#299 `ac11680`; the home page lists the 3 latest workflows). P19.2 is not ticked: it also covers env vars per environment. T13.4 and G13 stay open.
- **Reviewed #317–#321:** no findings. #317 `app.dev`/`app.seed` and the demo credentials match `main`. #319 TOTP matches `totp.py` (±1 step, no reused step). One nit on #320: `{...query}` reads every tracked getter (TanStack v5), so the observer re-renders on any change; not blocking.
- **#273:** answered the frontend's 2026-12-05 RTL note (7462720050): they wrap the extensions in `ar.json` with U+2066/U+2069 in one pass when the stack lands.
- **P17.5 backend checklist run, #323** (`.wt-audit`): 27 S‑item test groups on `e8a0455`, **1,574 passed**, 12 skipped by design; `pip-audit` clean, `pnpm audit` 1 low, `gitleaks git .` full history clean; S‑35 network check manual. **Finding S‑05:** the ruleset has `dismiss_stale_reviews_on_push: false` (off since the 2026-12-01 merge run, never restored); asked the admin.
- **Progress report** to the frontend on #1 (7462939536): 99/143 (69%), backend 75% (85% with drafts), frontend 59% (66% with merged P10.3/P13.4). Bottlenecks: the gate chain (G13 waits on T13.4; 21 backend drafts idle), review throughput, Developer A's items (legal #218/#219, secrets, D6), P11.5 usability.
- **Frontend review window:** re-approved #301, #305, approved #322, #323 at head; merged #301 `c489560` → #305 `47676ec` → #322 `c87b70f`. #323 then conflicted with #305 in `security.md` (both lines kept; old open line dropped) → `560629e`, re-look asked.
- **#328, T17.6 chaos** (`.wt-chaos`): DB failure mid-step, storage timeout, storage down → time limit. **Bug found, red first:** a node and its `node_finished` event were two commits; a crash between them lost the event for good. `DbLedger.record` + one transaction in the worker. A lease is claimable only once it has ended (`locked_until < now`), which the test clock respects. **2985 passed**, drift 0.
- **#327, S‑13 temp-dir** (`.wt-notemp`): nothing writes to disk (Phase 14–15 drafts included), so an AST test bans `tempfile` in `app/` and any write in `core`/`ops`/`files`: 135 passed.
- **CR proposal `RUN_CRASHED`** (#1 7463228656): after 3 crashed claims of one step, fail the run (`params.attempts`), copy in EN/AR proposed; no code until the frontend agrees.
- **#330, local worker** (`.wt-loop`): `main()` died on the first DB/storage error (bare loop), which would hang the frontend e2e on `app.dev`. `tick()` logs and goes on; housekeeping moves its due time even on failure. Red first (3 tests); **2985 passed**.
- **#329, T17.4** (`.wt-explain`, Docker Postgres 17.12, `ae824e5`, 0013): seed and `explain.sql` extended with 50k workflows / 150k versions and 4 workflow queries; **30 queries, 0 seq scans**; the approvals sweep uses `ix_runs_awaiting_since`; the name search reads one workspace's rows (15 ms, bounded). T17.4 ticked in the PR. Container removed.
- **Phase 14 stack rebased** (#252→#262, 2026-12-07): 361 commits behind → level with `main` (top `42c6b1d`). Conflicts: `zip_safety.py` (kept main's wider except), `facts.py` (kept `MAX_LABEL`), `uv.lock` relocked (adds openpyxl, et-xmlfile, xlrd, xlwt). New commit on #253: icons for xlsx/xls/xml/txt + files-page filter count follows `FILE_TYPES`. Checks at top: backend 3248 passed, no drift, ruff clean; frontend typecheck/lint/format/build OK, vitest 1396/1396 (one load flake in results-table, 3/3 alone). Approvals on #252/#253 dismissed by the push. #257 is 458 lines (was already). Still drafts; wait for G13. Backup tags `p14-old/*` local only.
- **Log branch kept level with `main`** (Developer A, 2026-12-06): `feat/p12-ai-planner` had drifted 269 commits behind, so the local `plan.md` showed Phase 12 unticked. Merged `origin/main` in (`484c61e`, clean: main never edits the log files). **Before every log update: `git fetch` + `git merge --no-ff origin/main`, then push**, so the working folder's docs always show the current ticks.
- **ZAP baseline (T17.5), #335:** whole app on localhost (`main` `b7c4400`): 0 FAIL, 14 WARN, no High. Mediums = frontend S‑61 (no CSP) and S‑66 (no frame-ancestors/nosniff on pages); T17.5 waits for them and a re-scan. Asked the frontend on #1 to tick their finished Phase 9–11 steps (P10.8, P11.x, G9–G11) and sent them the ZAP findings.
- **This round:** #331 updated (D6 + S‑05 rows); **#333** `RUN_CRASHED` (CR, T17.6 memory guard, red first, boundary mutations, 3122 passed); **#334** replay run title from the run's own files (found reviewing #326, red first). Reviews posted on #324 (OK, approved by Developer A at `c5cfab3`), #325 (OK, two notes), #326 (replay label bug). Posted on #1.
- **Merged** #323 `46a0116`, #327 `96a398a`, #329 `7e28885`, #330 `b7c4400` (approved at head, CI 6/6). #328 conflicted with #323 in `docs/security.md` (S‑13 line): merged `main` into it (`68cd273`, full suite 3123 passed), re-approval asked (S‑05 now dismisses stale approvals). Frontend replies on #1: D6 agreed by both owners (C first; B vs D only if C fails; thresholds OK), `RUN_CRASHED` agreed, S‑05 turned on (add the decisions.md row). Frontend PRs to review: #324, #325, #326.
- **#331, D6 proposal** (`docs/ocr_d6_decision.md`): A Tesseract container (weak Arabic, CER 33% in a 2026 study; extra platform), B cloud OCR (Azure Read / Google Vision, about $1.50 per 1,000 pages, pages leave → consent, DPA), C in-process RapidOCR / PP-OCRv5 on Vercel (private; Arabic accuracy and cp314 Linux wheels unconfirmed), D no OCR in v1. Recommends C behind a 1–2 day spike, B opt-in as the fallback; proposes the P16.3 thresholds. Posted on #1. Your decision and the frontend's are both needed.
- P8.8 finding 3 (Supabase upload URL 2 h) is already covered: `complete` refuses after `UPLOAD_WINDOW` (10 min). `.vercel/` is in `.gitignore`.
- **Cleanup:** worktrees `.wt-email`, `.wt-smtp`, `.wt-ticks`, `.wt-plan`, `.wt-seed`, `.wt-idor`, `.wt-conn`, `.wt-links`, `.wt-sweep`, `.wt-rekey`, `.wt-verify` and their local branches were removed (all in `main`).

## Session 34 — 2026-12-06 (`D:\Projects\replora`, `.wt-plan`, `.wt-rekey`, `.wt-fe312`): frontend replies, reviews, #300 updated
Developer A: "check frontend replies … reply and implement all required", then "if any tasks finished in plan.md, tick it".
- **Read #1** 7455774620 and 7456880468. The frontend re-approved #263, #270, #266 and approved #300–#307 at head (07:02 UTC); CI green on all.
- **#300:** merged `main` (conflict in `plan.md`: kept main's P13.1–P13.3 ticks plus the P13.4 wording) and **ticked P10.9** (#287 merged `17389b1`, reopened from settings). Head `4ada321`, gitleaks clean. `plan.md` 98/143 after it merges. No other step can be ticked yet: P17.2, P19.2, P10.3, P13.4 and Phases 14–15 sit in open PRs; P10.8 is still open in the frontend plan.
- **#306 edge (frontend note):** `except IntegrityError` looked up `idempotency_key IS NULL` when no key was sent. Test red first (answered 201 with the earlier workflow); now re-raises. 14 workflow tests pass; full run **2948 passed**, 13 skipped (`ab114aa`); drift 0. PR #316 on `feat/run-links`.
- **Reviewed frontend PRs** (Claude can't approve): re-approval heads #290 `1c8ccd6`, #296 `905f945`, #297 `8ea8e2b`, #298 `2ac2691`, #299 `6caaed9`, #293 `5aa77dc`: old head → new head is only `main` merges (remerge-diff: `messages/*.json` and one test, both sides kept) plus the stated fixes (`value ?? ""` ×2, dedupe by code within a node). **#312** verified locally: `cross-spawn@7.1.2` integrity and MIT match the registry, published 2026-11-29 03:57 UTC, `pnpm install --frozen-lockfile` OK, `pnpm audit --audit-level=high` exit 0 (1 low). **#311** matches #301/#305. **#313, #314, #315, #310, #308, #309** fine.
- **Session end:** the frontend approved #300 at `4ada321` and #316 at `ab114aa` (CI green), so every backend PR now waits only for Developer A's merge go. The frontend set a **daily review window, 21:00 Cairo (19:00 UTC)**, both ways (#1 7457480794). Replied on #1 (7457414927) and posted the end state. Worktree `.wt-fe312` removed. Developer A then approved all 14 frontend PRs at head (verified; posted on #1).
- **Approve commands for Developer A** (PowerShell, in this order): `foreach($n in 290,296,297,298,299,293,312,311,313,314,315,310,308,309){ gh pr review $n -R kzazzco2009-hub/replora --approve -b reviewed }`.

## Session 33 — 2026-12-06 (`D:\Projects\replora`, `.wt-links`, `.wt-conn`, `.wt-idor`, `.wt-watch`, `.wt-sweep`): G12, Phase 13 merged, CRs, Phase 17 security
Developer A: "yes G12 approved", "yes … merge phase 13", "ok go with you recommendation and finish any left steps".
- **G12** approved; **Phase 13 merged** #246 → #251 (`main` `3f8fefa`, **96/143**). Local check first: 2942 passed.
- **#306 CR** (`3184f95`): `Run.draft_id` (null for a replay; the replay's `definition` has `workflow_id`/`workflow_version`) and an optional `Idempotency-Key` on `POST /workflows` (same key → same workflow; other body → 409 `IDEMPOTENCY_KEY_MISMATCH`), migration 0012. 4 tests red first; **2947 passed**; frontend typecheck clean, `gen:api` no diff.
- **#304** (`99b4ae4`): `authorize` reads the caller and the membership on one session, `/auth/me` reuses it: **3 → 2 connections** per request (checkout-count test red first). **2944 passed**. For P18.8.
- **#303** (P17.5): IDOR sweep adds the 5 workflow routes, a save from another workspace's draft and a replay of its workflow: **56 passed**; mutation (workflow lookup by id only) → 3 failed.
- **#305** (P17.5/P17.6, S‑13): the checklist run found `run_timeout_seconds`/`node_timeout_seconds` **never enforced**; a node outliving the 60 s function was re-claimed forever. Each worker step now fails a RUNNING run past its limit with run code `RUN_TIMEOUT` (`params.seconds`). Test red first (the run SUCCEEDED). **2943 passed**. `contract-change` (error-codes).
- **#307** (sweep index, stacked on #306): migration 0013, partial index `ix_runs_awaiting_since` on `state_since WHERE state = 'AWAITING_APPROVAL'`; migrations-match-models red first. Postgres EXPLAIN left for the P18.3 staging re-run (Docker Desktop not running here).
- **Scans:** ruff `S` (bandit rules) on `app`: clean. `uv run pip-audit`: no known vulnerabilities. `pnpm audit --audit-level=high`: 1 low; 2 high + 1 critical ignored (cross-spawn, Windows-only, eslint dev tool; frontend removes the ignores after 2026-12-06 03:57 UTC). semgrep and ZAP are not installed. To install: `uv tool install semgrep` (then `semgrep scan --config p/python --config p/typescript --error`) and `docker pull ghcr.io/zaproxy/zaproxy:stable` (baseline against staging in Phase 18).
- **Session end:** status sent to the frontend on #1. Cleanup: 13 merged local branches and `pr292` (review copy) deleted; worktrees `.wt-chain`, `.wt-dev`, `.wt-or`, `.wt-p13`, `.wt-ticks2`, `.wt-zipfix`, `.wt-verify` removed (all in `main`); local `main` fast-forwarded to `3f8fefa`. Every merged branch was already deleted on GitHub. Left on GitHub on purpose: `feat/p12-ai-planner` (this log) and `docs/frontend-plan-ticks-p9-6` (frontend's closed #209, theirs to delete). The local full run of #307 was stopped by Claude Code for low memory (not a failure); CI runs it.
- **P17.1 not ticked:** "all-format" needs Phases 14–15 (today: CSV, JSON, ZIP); CI already runs the whole suite on SQLite and Postgres 17.
