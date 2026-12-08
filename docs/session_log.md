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
> `git status --short` must print nothing. **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Worktrees: see step 4 of "Resume on any machine" below. Remove any you don't need with `git worktree remove <dir>`. Then read "Current status" and Session 37, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8, 12 done.** **13: done, G13 approved by Developer A 2026-12-08** (tick and `decisions.md` row in #396 `908a990`). **14: open**, #252 → #262 **ready for review** (top `42c6b1d`, T14.1–T14.6 tested); `main` must be merged up the stack first, blocked by `main`'s red frontend typecheck (the pre-commit hook runs it). **15: written**, drafts #272 → #281; waits for G14. **16: written as drafts** #389 → #394 (design, contract, detection, engine, `ocr`, pipeline); waits for G15. **18: P18.4 draft** #395 (RLS). **Progress:** `plan.md` on the local log branch **105/143** steps (with #396). |
| Last full run | Session 39: Phase 16 top `aed6fe5` **3390 passed**, 13 skipped, drift 0 (also `171c794` 3335, `8ab6f60` 3370); **#395** `b334377` on local **Postgres 17.12** (Docker): **3137 passed**, 12 skipped. |
| `main` | `d96c2b5`, **CI red (frontend typecheck)**: #354 made `Seed.workflow` required in `e2e/support/flow.ts`; #346's `wizard.spec.ts:34` passes `{ review: "", finished: "" }`. Fix (frontend): add `workflow: ""`. This blocks every merge, Dependabot #377/#384 included. |
| Open PRs (backend) | **#396** (ticks: 17 tests, P11.1, P11.4, T13.4; needs the frontend's review). Drafts: #252–#262 (14), #272–#281 (15), #389–#394 (16), #395 (P18.4). |
| Open PRs (frontend) | Approved by Developer A, not merged: #342, #343, #348–#353, #359, #360, #369, #371, #372, #385. **#388** (Save as workflow on results): reviewed at `f1b4208`, OK in substance (comment review); approve at its head after it merges `main` (conflicts in 4 files from #344's squash). Dependabot #377, #384: rebased (approvals dismissed), frontend job red only because of `main`. |
| Waiting on Developer A | Rotate staging secrets before Phase 18. |
| Waiting on frontend | Fix `main`'s typecheck; review #396; merge their approved chain; ZIP draft shape (`DraftCreate.member_paths`); `operations.ocr` + 7 `OCR_*` copy and `plans.read_scan` when Phase 16 nears. **Review window:** 21:00 Cairo (19:00 UTC). |
| Next step | 1) Read #1 and the reviews after Session 39's posts (7530961488, 7531064939). 2) Once `main` is green: merge `main` into #252, then each branch into the next up to #262 (`.wt-p14`; dry run done: conflicts only in `backend/app/ops/codes.py` and `contracts/error-codes.json`, keep both sides, and in the JSON join the entries with `},`), run the full suite at the top, push, ask for re-approval (remerge-diff), merge in one window once approved at head with CI green; then tick P14.1–P14.5, T14.1–T14.6 and G14 (backend gate, ask Developer A). 3) Review #388; re-approve #377/#384 once `main` is green. 4) After #338's ZAP re-scan: T17.5. |
| Blockers | `main` red (frontend fix, one line): blocks every merge and the Phase 14 `main` merge. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: `git switch main; git pull --ff-only` (Phase 14 stack top `feat/p14-9-pipelines` in `.wt-p14`; Phase 15 top `feat/p15-7-pipelines` in `.wt-p15`). `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (after the Session 34 reply).
4. Worktrees (all clean, all pushed): `.wt-p14` (Phase 14 top #262), `.wt-p15` (Phase 15 top #281), `.wt-p16b` (Phase 16 branches and `feat/p18-4-rls`; `backend/models/ocr` fetched), `.wt-ocr` spike/d6-rapidocr (keep), `.wt-legal` (#219/#370), `.wt-ticks` (#396), `.wt-t14-6-check` and `.wt-ocr-real` (first machine only, files not worktrees). Remove each after its PR merges. Merged worktrees and 40 old local branches were removed in Session 39.
5. Merge once approved at head with CI green: #367, #365, #386, #387; #362 after #338. Then G13 (#337) → mark #252 → #262 ready → merge → G14 → #272 → #281.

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
  - **Merged** (Developer A's go, approved at head, CI green): #328 (T17.6 chaos), #363 (CR `failure_issues`). #364 conflicted in `decisions.md` after #363: merged `main`, kept both rows, pushed `8ded511` (re-approval needed).
  - **#366** (`.wt-t176`): ticks T17.6 in `testing.md` (`test_worker.py` 11 passed on `e27b525`). P17.6 stays open for the S‑13 node limit.
  - **Progress report** sent on #1: steps 102/143 (71%), tests 99/161 (61%).
  - **`legal.txt`** (`D:\Projects\legal.txt` and `.wt-t14-6-check\legal.txt`): Developer A's steps for the #218/#219 legal review, OCR real scans and the T14.6 Excel/LibreOffice check (`t14-6-check.xlsx`, 14 cases, all text cells, no `<f>`).
  - **#367, CR `NODE_TIMEOUT`** (`.wt-ntime`, Developer A: "go with recommendation"): `node_timeout_seconds` was declared but never checked. The executor times each node (`timer=`, injectable) and fails one past its limit as `NODE_FAILED` (`error: NODE_TIMEOUT`, `params.seconds`), no output kept, no retry once the time is used up. Red first (3 tests). Full run on `febf87c`: 3129 passed, 1 failed (`test_every_code_an_operation_can_give_is_in_the_catalogue`: the code was missing from `OperationCode`), fixed in `f6a01e9` (48 related passed); drift 0; vitest 1405/1405.
  - **Phase 15 rebased** (`.wt-p15`): `git rebase --onto 42c6b1d p14-old/p14-9-pipelines`; old tips tagged `p15-old/*`. 8 of 9 commits applied unchanged (`range-diff` `=`); the ZIP `FILE_CORRUPT` fix was dropped (already on `main`); `facts.py` conflict resolved keeping `MAX_LABEL` and `reads`/`_table`. New commit `078a348` (on #274): pdf/docx/pptx icons and `fileTypes` labels (typecheck fails by design without them, like `219025c` for Phase 14). Frontend vitest on the top: 1397 passed, 1 failed = the operation-code parity test (15 Phase 15 codes need the frontend's copy). `results-table.test.tsx` flaked once under load (4/4 alone).
  - **Cleanup:** `.wt-chaos`, `.wt-fail` and their branches removed.
  - **Developer A, later:** "for the legal review, consider it approved and give me a facility as admin to make changes on it; for OCR, Excel and LibreOffice, you run the tests with the same steps and if accepted 100% consider it tested from me totally".
  - **Legal (#218/#219): approved by Developer A (2026-12-08), without a lawyer's review.** Choices (asked): **no in-app editor**; the legal text moves into versioned files in the repo, and an edit goes live by a merged PR (**versions + publish**: each file carries a version and an effective date; git history keeps what users saw). Frontend code, so proposed on #219 for the frontend to build. Still open in the text (from `legal.txt` step 2): a real contact address, who runs the service, the processors and region (Supabase and Vercel in Frankfurt, Gmail SMTP), and a cookies section.
  - **T14.6, run by Claude in the real programs, 100% pass (accepted by Developer A):** file `t14-6-check.xlsx` (Phase 14 `export_xlsx`, `42c6b1d`), 14 cases. **Excel 16.0 build 20527** (COM, `excel-check.ps1`): opened 14/14 (no formula, exact text, case-sensitive, no hyperlink), re-saved and reopened 14/14, 0 DDE/OLE links, no calculator started. **LibreOffice 26.8.3.1** (UNO, `lo_check.py`): opened 14/14, re-saved and reopened 14/14, 0 DDE links. PDFs of both checked by eye: Arabic joined and right-aligned, mixed line in the right order. Notes: Excel shows the two-line cell on one line because wrap is off (the value holds both lines); LibreOffice marks numeric-looking text with a leading `'` in `Formula` (it is text, as wanted). `soffice --version` hangs while an instance runs (it hands off to it); the version came from the file info. **Tick T14.6 when Phase 14 merges.**
  - **OCR (D6/P16.3): stress set, all thresholds pass (accepted by Developer A in place of real scans).** No real scans exist, so `scripts/spike/ocr/stress_holdout.py` (spike branch) makes 80 new pages degraded like phone photos/photocopies (±4° skew, perspective, shadow, grey paper, blur, noise, JPEG 45–75). `measure.py`: English CER **0.08%**, Arabic CER **4.14%** (worst pages 14.2%, 10.2%), memory 155 MiB, time English 5.4 s mean, Arabic **4.6 s mean / 6.0 s max** when run alone (11.0 s in the first run while the laptop was busy). Written up in `docs/reports/d6-ocr-spike.md` § "Stress set". The thresholds become final when the frontend agrees (D6 is an owner decision).
  - **Posted:** state on #1 (**7517636540**), legal approval and the versioned-files proposal on #219 (**7517642591**). OCR write-up pushed on `spike/d6-rapidocr` `b1465a8` (committed script reproduces the same 80 pages byte for byte).
  - **Phase 15 pushed:** 7 branches with `--force-with-lease` against their old SHAs (drafts, no reviews, nothing dismissed): `p15-formats-design` `0d7e073`, `p15-2-contract` `078a348`, `p15-3-detect` `53092f4`, `p15-4-pdf` `1e39a6a`, `p15-5-docx` `d272bc6`, `p15-6-pptx` `957e516`, `p15-7-pipelines` `0e31971`. Old tips are local tags `p15-old/*` (first machine).

## Session 36 — 2026-12-07 (`D:\Projects\replora`, `.wt-p14`, `.wt-zap`): ZAP baseline, Phase 14 rebased, final state
Developer A: "start the zap baseline for T17.5", "rebase the Phase 14 draft stack", "tick any finished steps of phase 14,15,16", "update session_log.md to the final state".
- **ZAP baseline, #335** (see Session 35 notes): no High; T17.5 waits for the frontend's S‑61/S‑66 and a re-scan.
- **Phase 14 stack rebased** (#252 → #262): 361 commits behind → level with `main` (top `42c6b1d`). `git rebase --onto` layer by layer, old tips kept as local tags `p14-old/*`; range-diff `=` on 11 of 14 commits, `!` only where conflicts were resolved. Conflicts: `zip_safety.py` (kept main's wider `except`), `facts.py` (kept `MAX_LABEL`), `uv.lock` relocked from main's (adds openpyxl, et-xmlfile, xlrd, xlwt). **New commit on #253** (`fix(frontend)`): icons for xlsx/xls/xml/txt in `FILE_TYPE_ICONS` (typecheck failed without them) and the files-page filter count follows `FILE_TYPES`. Checks at the top: backend **3248 passed**, 13 skipped, drift 0, ruff clean; frontend typecheck, lint, format, build OK, vitest **1396/1396** (one run timed out in `results-table.test.tsx`, untouched by the stack; 3/3 alone, flaky under load). gitleaks clean; pushed with `--force-with-lease` against the old tips. Approvals on #252/#253 dismissed (they were 361 commits behind). #257 is 458 lines (already was). Posted on #1 (7466037105).
- **Ticks:** none possible for Phases 14–16. All their steps are open on `main`; 14 and 15 are written but in drafts behind G13/G14, 16 has only the D6 decision and the spike. `plan.md` on `main` stays **101/143**.
- **Log branch:** merged `main` in before each update (rule from Session 35), so the working folder's `plan.md` matches `main`.
