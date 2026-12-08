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
> `git status --short` must print nothing. **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Worktrees: see step 4 of "Resume on any machine" below. Remove any you don't need with `git worktree remove <dir>`. Then read "Current status" and Session 36, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8, 12 done** (G12 2026-12-06). **13:** P13.1–P13.4 merged; **T13.4 is #337** (frontend e2e, reviewed OK): when it merges, tick T13.4 and report G13. **14: written**, drafts #252 → #262 (rebased 2026-12-07, top `42c6b1d`; #252/#253 re-approved by the frontend); waits for G13. **15: written**, drafts #272 → #281, not rebased; waits for G14. **16:** D6 decided (option C), spike passed; no product code. **17:** P17.2, P17.3, T17.4 done; P17.5 backend part + ZAP baseline merged; **T17.5** waits for #338 (CSP) and a re-scan on a production build; **P17.6/T17.6** waits for #328. **Progress:** `plan.md` on `main` **101/143** (71%). |
| Last full run | Session 37: #328 `a70f618` **3127 passed**, 13 skipped, drift 0; #364 `959a6d2` 3127 passed, drift 0; #363 `2234f51` 3123 passed + 1 guard test fixed in `be27c05` (unit + worker + runs 2245 passed); frontend vitest 1394/1394, typecheck, lint OK. |
| `main` | `1bcb87d` (the frontend merged #331, #333, #334, #335 and their #324 on 2026-12-07). |
| Open PRs (backend) | **Need the frontend's approval at head:** #328 `a70f618` (T17.6 chaos; conflict resolved), #362 `3895470` (docs: S‑61 as built, T10.6, T10.11), **#363** `be27c05` (CR `Run.failure_issues`), **#364** `959a6d2` (CR `WorkflowCreate.run_id`, migration 0014), **#365** `2a4f5dd` (CR `RegisterRequest.timezone`). All CI 6/6. Drafts: #252–#262 (14), #272–#281 (15). |
| Open PRs (frontend) | **All approved by Developer A at head (2026-12-08)** after Claude's reviews: #325, #326, #332, #336–#361 (stacked #348 → #352 and #353 included), Dependabot #199, #202, #203. The frontend merges them in their chain. #197 waits until Dec 10. Drafts #217 (superseded by #338), #218/#219 (legal). |
| Waiting on Developer A | 1) Merge go is standing: #328, #362, #363, #364, #365 once approved at head with CI green. 2) Legal review of #218/#219. 3) Rotate staging secrets before Phase 18. 4) T14.6 Excel/LibreOffice check (after Phase 14). 5) Real scanned pages for D6/P16.3. 6) Approve G13 when reported. |
| Waiting on frontend | Approvals of #328, #362, #363, #364, #365; **agree the ZIP draft shape** (#1 7515049603: `DraftCreate.member_paths`); merge #337 (T13.4) and #338 (CSP); the "view versions" assertion on #337 (optional). **Review window:** 21:00 Cairo (19:00 UTC) daily. |
| Next step | 1) Read #1 and the reviews. 2) Merge #328, #362, #363, #364, #365 when approved; then merge `main` into this branch so `plan.md` shows the frontend's ticks. 4) After #328: tick T17.6/P17.6 in a small PR. 5) After #337: tick T13.4, report G13 to Developer A, then mark #252 → #262 ready and merge in order in one window. 6) After #338: ZAP re-scan on a production build (`.wt-zap`, recipe in `docs/reports/p17-5-zap-baseline.md`; `style-src 'unsafe-inline'` is accepted), tick T17.5. 7) When the frontend agrees the ZIP shape: build it (CR, `contract-change`). |
| Blockers | None on the backend. G13 waits for #337 to merge. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: `git switch main; git pull --ff-only` (Phase 14 stack top `feat/p14-9-pipelines` in `.wt-p14`; Phase 15 top `feat/p15-7-pipelines` in `.wt-p15`). `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (after the Session 34 reply).
4. Worktrees (all clean, all pushed; one per open PR): `.wt-chaos` #328, `.wt-docs` #362, `.wt-fail` #363, `.wt-save` #364, `.wt-tz` #365, `.wt-zap` (#335 merged; keep for the ZAP re-scan), `.wt-ocr` spike/d6-rapidocr (keep), `.wt-p14` (Phase 14 top #262), `.wt-p15` (Phase 15 top #281). Remove each after its PR merges. On another machine, recreate one with `git worktree add .wt-x <branch>`.
5. Merge once approved at head with CI green: #328, #362, #363, #364, #365 (independent). Then G13 (#337) → mark #252 → #262 ready → merge → G14 → #272 → #281.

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
| 13 Replay | 4/4 | 3/4 (T13.4 frontend e2e) | — | ☐ |
| 14 Formats A | 5/5 written (drafts #252–#262, rebased 2026-12-07) | T14.1–T14.6 tested (Excel + LibreOffice) | S‑38, S‑39 tested | ☐ |
| 15 Formats B | 5/5 written (drafts #272–#281, not rebased) | T15.* tested in drafts | S‑41, S‑42 tested in drafts | ☐ |
| 16 Formats C | 0/4 (D6 decided: option C; spike passed) | 0/4 | 0/1 | ☐ |
| 17 Hardening | P17.2, P17.3 ticked; P17.5 backend part (#323); ZAP #335; P17.6 after #328/#333 | T17.2, T17.4 done | Phase 17 notes in `security.md` | ☐ |
| 18 Supabase | 0/8 | 0/7 | 0/4 | ☐ |
| 19 Vercel | 0/8 (P19.2 mailer in #263) | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 19–34 are in the archive too.

---

## Session 37 — 2026-12-08 (`D:\Projects\replora`, `.wt-chaos`, `.wt-fail`, `.wt-save`, `.wt-docs`): frontend replies built, two CRs, reviews
Developer A: "start the 5 steps", then "check frontend replies from the last reply we send … implement them and reply on them".
- **Read #1** 7474603124 → 7492979745 (frontend, 2026-12-07): they merged #331, #333, #334, #335 and their #324 (`main` `1bcb87d`), re-approved #252/#253, and opened #336–#361. Their asks: failed-run reasons, S‑61 wording, ZAP re-scan on a production build, P10.8 tick, `run_id` save, ZIP in drafts, T10.6/T10.11 wording, #328 conflict.
- **Decisions (Developer A, 2026-12-08):** ZIP → the backend expands it (shape proposed on #1, waits for the frontend's agreement); `run_id` CR → yes.
- **#328** (`.wt-chaos`): merged `main`; conflict in `tests/integration/test_worker.py` (chaos tests + RUN_CRASHED tests, both kept). Probe showed the storage-down run still fails by `RUN_TIMEOUT`, now asserted. `a70f618`: **3127 passed**, 13 skipped, drift 0, ruff clean, gitleaks clean. Approval at `68cd273` dismissed by the push (it had conflicted anyway).
- **#363, CR `Run.failure_issues`** (`.wt-fail`): a FAILED run carries its issues (`RUN_TIMEOUT`, `RUN_CRASHED`, `OUTPUT_MISSING`, node ones); empty otherwise. Red first (3 worker tests read the reason through the API). The Run field guard in `test_run_stubs.py` updated. `schema.d.ts` regenerated, and `failure_issues: []` added to the base MSW run mock (`tsc` needs it: response fields with a default are required). Full suite 3123 + guard fix; vitest 1394/1394.
- **#364, CR `WorkflowCreate.run_id`** (`.wt-save`): saves the definition a run of the draft used (else 404); `workflows.run_id`, migration **0014**, makes the same key with another run a 409. Red first (3 tests, 422 before). **3127 passed**, drift 0.
- **#362, docs** (`.wt-docs`): S‑61 row as built in #338 (`style-src 'unsafe-inline'` an accepted exception), T10.6 server-paged (both `testing.md` files), T10.11 → Settings → Getting started.
- **Reviews posted (all OK):** #337 (note: "view versions" not asserted; stale comment), #338, #341 (tried `%252e`, backslash, malformed `%`), #344 (put `runId` in the key identity after #364), #339 (keep P10.8: the gap goes through CR #363), #336, #342, #358, #332, #325, #326. Reply on #1: 7515049603.
- **Cleanup:** worktrees `.wt-crash`, `.wt-d6`, `.wt-title` and their branches removed (#333, #331, #334 merged). `.wt-*/` added to this clone's `.git/info/exclude`.
- **Approve commands for Developer A** (PowerShell; each PR was reviewed at the head shown above): `foreach($n in 325,326,332,336,337,338,339,341,342,344,358){ gh pr review $n -R kzazzco2009-hub/replora --approve -b reviewed }`.
- **Later the same day** (Developer A: "build timezone CR and answer #358 [#359] license question and review the remaining 18 PRs"): five frontend comments from that morning (7509735538 → 7515024431) had been missed in the first reply; answered on #1 (7515155310, 7515389089, 7515445887).
  - **#365, CR `RegisterRequest.timezone`** (`.wt-tz`): optional IANA zone at sign-up, validated like `PATCH /auth/me`, UTC when omitted, an existing account unchanged (S‑26). It defaults to `null`, not `"UTC"`: openapi-typescript v7 `defaultNonNullable` made it required in `schema.d.ts` and broke `sign-up-form.tsx` (`tsc`). Red first; **3128 passed**, drift 0.
  - **#359 license:** FSL-1.1 (Sentry packages via `lighthouse`) is acceptable for a dev-only, never-shipped tool. No dependency-license rule exists yet; proposed one (runtime OSI-approved only) as an owner decision.
  - **Reviewed the remaining 18** (#340, #343, #345–#357, #359–#361): all OK; notes on #349 (`lastModified` in the duplicate key), #355 (repo growth), #357 (Phase 15 op ids missing from `operationIds`).
  - **Developer A approved every open frontend PR** (and Dependabot #199/#202/#203). Only #328, #362–#365 (frontend to approve) and #197 (Dec 10) stay unapproved.
  - `plan.md` on this branch = `main` (111 ticked lines); nothing merged on `main` today.
  - **G13:** only #337 (T13.4) is left. It's approved, and the frontend merges it; then tick T13.4 and report G13.

## Session 36 — 2026-12-07 (`D:\Projects\replora`, `.wt-p14`, `.wt-zap`): ZAP baseline, Phase 14 rebased, final state
Developer A: "start the zap baseline for T17.5", "rebase the Phase 14 draft stack", "tick any finished steps of phase 14,15,16", "update session_log.md to the final state".
- **ZAP baseline, #335** (see Session 35 notes): no High; T17.5 waits for the frontend's S‑61/S‑66 and a re-scan.
- **Phase 14 stack rebased** (#252 → #262): 361 commits behind → level with `main` (top `42c6b1d`). `git rebase --onto` layer by layer, old tips kept as local tags `p14-old/*`; range-diff `=` on 11 of 14 commits, `!` only where conflicts were resolved. Conflicts: `zip_safety.py` (kept main's wider `except`), `facts.py` (kept `MAX_LABEL`), `uv.lock` relocked from main's (adds openpyxl, et-xmlfile, xlrd, xlwt). **New commit on #253** (`fix(frontend)`): icons for xlsx/xls/xml/txt in `FILE_TYPE_ICONS` (typecheck failed without them) and the files-page filter count follows `FILE_TYPES`. Checks at the top: backend **3248 passed**, 13 skipped, drift 0, ruff clean; frontend typecheck, lint, format, build OK, vitest **1396/1396** (one run timed out in `results-table.test.tsx`, untouched by the stack; 3/3 alone, flaky under load). gitleaks clean; pushed with `--force-with-lease` against the old tips. Approvals on #252/#253 dismissed (they were 361 commits behind). #257 is 458 lines (already was). Posted on #1 (7466037105).
- **Ticks:** none possible for Phases 14–16. All their steps are open on `main`; 14 and 15 are written but in drafts behind G13/G14, 16 has only the D6 decision and the spike. `plan.md` on `main` stays **101/143**.
- **Log branch:** merged `main` in before each update (rule from Session 35), so the working folder's `plan.md` matches `main`.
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
- **Log branch kept level with `main`** (Developer A, 2026-12-06): `feat/p12-ai-planner` had drifted 269 commits behind, so the local `plan.md` showed Phase 12 unticked. Merged `origin/main` in (`484c61e`, clean: main never edits the log files). **Before every log update: `git fetch` + `git merge --no-ff origin/main`, then push**, so the working folder's docs always show the current ticks.
- **ZAP baseline (T17.5), #335:** whole app on localhost (`main` `b7c4400`): 0 FAIL, 14 WARN, no High. Mediums = frontend S‑61 (no CSP) and S‑66 (no frame-ancestors/nosniff on pages); T17.5 waits for them and a re-scan. Asked the frontend on #1 to tick their finished Phase 9–11 steps (P10.8, P11.x, G9–G11) and sent them the ZAP findings.
- **This round:** #331 updated (D6 + S‑05 rows); **#333** `RUN_CRASHED` (CR, T17.6 memory guard, red first, boundary mutations, 3122 passed); **#334** replay run title from the run's own files (found reviewing #326, red first). Reviews posted on #324 (OK, approved by Developer A at `c5cfab3`), #325 (OK, two notes), #326 (replay label bug). Posted on #1.
- **Merged** #323 `46a0116`, #327 `96a398a`, #329 `7e28885`, #330 `b7c4400` (approved at head, CI 6/6). #328 conflicted with #323 in `docs/security.md` (S‑13 line): merged `main` into it (`68cd273`, full suite 3123 passed), re-approval asked (S‑05 now dismisses stale approvals). Frontend replies on #1: D6 agreed by both owners (C first; B vs D only if C fails; thresholds OK), `RUN_CRASHED` agreed, S‑05 turned on (add the decisions.md row). Frontend PRs to review: #324, #325, #326.
- **#331, D6 proposal** (`docs/ocr_d6_decision.md`): A Tesseract container (weak Arabic, CER 33% in a 2026 study; extra platform), B cloud OCR (Azure Read / Google Vision, about $1.50 per 1,000 pages, pages leave → consent, DPA), C in-process RapidOCR / PP-OCRv5 on Vercel (private; Arabic accuracy and cp314 Linux wheels unconfirmed), D no OCR in v1. Recommends C behind a 1–2 day spike, B opt-in as the fallback; proposes the P16.3 thresholds. Posted on #1. Your decision and the frontend's are both needed.
- P8.8 finding 3 (Supabase upload URL 2 h) is already covered: `complete` refuses after `UPLOAD_WINDOW` (10 min). `.vercel/` is in `.gitignore`.
- **Cleanup:** worktrees `.wt-email`, `.wt-smtp`, `.wt-ticks`, `.wt-plan`, `.wt-seed`, `.wt-idor`, `.wt-conn`, `.wt-links`, `.wt-sweep`, `.wt-rekey`, `.wt-verify` and their local branches were removed (all in `main`).
