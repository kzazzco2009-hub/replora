# Replora — Session Log

**Read this file first at the start of every session.** Then continue from "Next step".
Add one entry per session, newest at the top. For each step, record what was done, the commands run, the results (pass/fail counts) and the decisions made. **Keep this file short:** when a session is more than 3 sessions old, move it to `session_log_archive.md`.

> **Start here (next session). Claude: before anything else, ask Developer A to run these commands in PowerShell, one at a time, and paste the output. Don't start any work until they have.**
>
> ```powershell
> cd D:\Projects\replora
> git fetch --all --prune
> git worktree remove .wt-fix
> git switch feat/p12-ai-planner
> git pull --ff-only
> git status --short
> gh pr list -R kzazzco2009-hub/replora --state open --limit 200
> ```
>
> The `.wt-fix` line is only for the machine that has that folder (first machine); skip it elsewhere. It is clean and pushed (#222). `git status --short` must print nothing. **This file is newest on `feat/p12-ai-planner`** until that work merges. Then read "Current status" and Session 27, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8 done: G8 ticked on `main`** (#223 `c00da34`; I3 still needs G10). **12 (AI planner):** backend chain #224 → #225 → #227 → #226 → #228 → #229 → #230 merging (script, one at a time, each green on the current `main`); then tick P12.1–P12.4, T12, S-70…S-74 with evidence. **G12 waits for P12.5** (frontend #238/#239 + flag PR). **13 (replay): backend done and ticked in #251 (P13.1–P13.3, T13.1–T13.3)**, drafts (Developer A's exception): #246 design → #247 save/list/get/delete → #248 replay-check → #249 run from a workflow → #251 mapping → new version. No contract change. None merges before G12. |
| Last full run | `feat/p13-5-mapping` `32a145a` (on `main` `c00da34` + PRs 2–5): **2755 passed**, 13 skipped (SQLite); drift 0; ruff clean. `feat/p12-ai-planner`: 2835 passed (Session 28). |
| `main` | Moving: the frontend is merging its stack (#138 `09e7f22`, #139 `896a225`). #222 `bd8b10c`, #223 `c00da34`, #235 `983f757`. |
| Open PRs (backend) | Chain #224–#230 (approved at heads, merging). #250 `92e049a` AI-off `decisions.md` row (needs the frontend's review). Drafts #246, #247, #248, #249, #251 (Phase 13). |
| Merge method | Merge commits, only with approval **at the head** and the 5 required checks green **against the current `main`**. GitHub recomputes a PR's base lazily: before close/reopen, wait until `pulls/{n}` shows `base.sha` = `main` tip and `mergeable` not null; then check `BASE_SHA` in the CI log. A reopen right after a merge tested the old base twice this session (#222, #224). Script: `merge-chain.ps1` logic in Session 29. |
| Waiting on Developer A | Nothing open. AI-off decided and agreed (#250). |
| Waiting on frontend | 1) Review #250. 2) Merge their stack bottom-up (Developer A approved all heads, #237 at `5a81158`). 3) G9: merge #245 (P9.6) and #234 (P9.8), tick P9.6–P9.8, refresh their status. 4) P12.5: #238/#239 + `NEXT_PUBLIC_AI_PLANNER` flag PR. 5) Review #246 and #247–#251. |
| Next step | 1) Read #1 after id **7426381637** and #246 after **7426265369**. 2) Check the chain result; if a STOP, read the reason and rerun. 3) After the chain: tick Phase 12 backend items with evidence (full run on `main`, S-74 bundle grep on `main`). 4) When P12.5 is in: ask both for G12; then Phase 13 PRs become ready for review and merge in order (#246 → #247 → … → #251). 5) Email sender (Resend, P19.2) before any production-mode deploy. |
| Blockers | None. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: stay on that branch for Phase 12, or `git switch main; git pull --ff-only`. `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (id > 7426381637).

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
| 8 API + worker | 9/9 | 10/10 | 6/6 | ☐ (Developer A approved 2026-12-02, after #221 merges) |
| 9 FE foundation | 5/8 (P9.4, P9.5 ticked in #160) | 0/9 | 0/5 | ☐ |
| 10 FE core flow | 0/10 | 0/11 | 0/2 | ☐ |
| 11 UX + a11y | 0/5 | 1/7 | — | ☐ |
| 12 AI planner | Written, not merged (plan tasks 1–6 of 6); nothing ticked yet | 0/6 | 0/5 | ☐ |
| 13 Replay | 0/4 | 0/4 | — | ☐ |
| 14 Formats A | 0/5 | 0/6 | 0/2 | ☐ |
| 15 Formats B | 0/5 | 0/4 | 0/2 | ☐ |
| 16 Formats C | 0/4 | 0/4 | 0/1 | ☐ |
| 17 Hardening | 0/8 | 0/8 | all | ☐ |
| 18 Supabase | 0/8 | 0/7 | 0/4 | ☐ |
| 19 Vercel | 0/8 | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 20–23 are in the archive too.

---

## Session 29 — 2026-12-04/05 (`D:\Projects\replora`, `.wt-p13`, `.wt-docs`): merges, Phase 13 backend, AI-off agreed

- **Merged (Developer A: yes), merge commits, approved at the head:** #223 `c00da34` (G8 on `main`), #222 `bd8b10c`. #222's first rebuild tested `bc8175b` (old base; audit red), the second `c00da34`, green (run 47439393635).
- **Phase 12 chain:** a script merges #224 → #230 in order. First try stopped safely: #224 green but on old base `bc8175b`; script now waits for GitHub's `base.sha` to equal the `main` tip and retries if `main` moves.
- **Phase 13 (Developer A: "go with phase 13 steps"), red first each time, from worktree `.wt-p13`:**
  - #247 (P13.1): save (valid draft only, else 422 `DRAFT_INVALID`; version 1 pinned with `workflow_id`/`workflow_version`), list (`q`, cursor, newest first), get with `versions`, get version, soft delete (404 after). 9 failed (501) → 9 passed.
  - #248 (P13.2): `replay-check`, `app/core/drift.py` (normalized name first, else difflib 0.6). 6 + 5 tests, red first.
  - #249 (P13.2): `POST /runs {workflow_id, version, file_ids}`; drift → `NEEDS_REVIEW` with `INPUT_COLUMNS_MISSING`; same report sha256 as the first run. `ReplayInput` now carries the artifact type, not a ref. 5 failed → 5 passed.
  - #251 (P13.3): `POST /versions` mapping → `map_columns` inserted after the input's parser (`app/core/remap.py`), stale base 409, 422 cases, validator, new `plan_hash`. 9 failed → 9 passed; full suite at `32a145a` 2755 passed, 13 skipped; drift 0.
  - `/resolve` can't move a drift run on (choices must answer an issue with `options`), approve gives 409: only cancel or mapping.
- **Frontend (#1 7425712069, 7425851543; #246 7425819280):** #237 re-approved by Developer A at `5a81158`; frontend agreed to AI-off (build flag `NEXT_PUBLIC_AI_PLANNER`). Row in **#250**. Replied: #246 7426265369; #1 7426272530 (replies, state of both tracks, requests).
- **Flint (Recursive, free on OpenRouter):** no published data policy for the free endpoint; tested in Session 27: both names refused our request settings. AI-off stands.
- **Frontend state read:** P9.1–P9.5, P9.6 PRs 1–6, all of P9.7 merged; #245 (P9.6) and #234 (P9.8) open. Phase 10 and 11 all open in the stack (P10.8 not started; P11.4 started). P12.5 #238/#239 open. P13.4 not started.
- **Local branch `feat/p12-ai-planner`:** merged `origin/main` so its docs show G8 ticked.
- **Phase 13 completed on the backend (Developer A: "complete phase 13"):** gaps closed, each red or mutation-checked: `%`/`_` literal in the name search (#247 `a495cee`), saving and mapping spend the drafts limit (#247, #251 `c41ccc6`), a run from a workflow pins `runs.definition` (#249 `cc9d7f1`). Full suite at `c41ccc6`: **2758 passed**, 13 skipped; drift 0. **Ticked in #251 (`9dcecd9`): P13.1–P13.3, T13.1–T13.3**, S-52 note. P13.4/T13.4 and G13 are the frontend's.
- **Asked the frontend (#1 7426381637)** for a step-by-step status of P9.6–P11.5 with evidence; rule from Developer A: tick a step as soon as it is finished.
- **Dependabot alert 1 (critical) on `main`:** cross-spawn GHSA-ghv9-86vm-4v8m (< 7.1.0), dev-only through eslint; fixed by the agreed 7.1.2 pin (frontend, on/after 2026-12-06 03:57 UTC).
- **Merge chain:** stopped twice without merging (#224's `base.sha` lags while the frontend merges #138–#141). Script now follows `main` while waiting (up to 2 hours per PR).
## Session 28 — 2026-12-04 (`D:\Projects\replora`): every frontend comment answered, merges blocked by the audit

- **Read on #1:** 7394957752 to 7418306756 (8 comments). The frontend approved #222, #223 and #224–#230 at their heads and accepted the #229 Change Request. Developer A approved #235 and said yes to merging #223, #222 and the chain.
- **Rebuilt #223 and #222 on `main` `bc8175b`:** backend, Postgres, contract and gitleaks green; the required Frontend check fails on `pnpm audit`, on two `cross-spawn` advisories: GHSA-m6qr-m48x-3xhh (fixed 7.1.0, the one #235 ignores) and **GHSA-w3gc-668g-rf8f** (fixed only in 7.1.1). `mergeStateStatus` BLOCKED. **Nothing merged.**
- **Frontend stack heads (#138–#175, #181–#196) checked:** all match their tables; own commits are only `d3bc86f`, `209b576`, `d3bde25`; `git show --remerge-diff` on every merge shows hand resolutions only in #145 `f1be506` and #162 `10da4d6`, both correct.
- **New frontend PRs #231–#245 read against the backend** (no tests run); notes on each. Findings: #231 a node's `error_code` is an operation code (map via `operation_codes`); #237 the backend refuses deletion for any owned non-personal workspace, not only shared ones. Everything else matches (S-72 consent audited as `planner.called`; 5 rows, 200 characters; 90-day output purge; 409s from `complete`).
- **Approvals (Developer A):** every frontend stack head #138–#196, #231–#245, and #235 at `17e24a1`.
- **Audit research:** `cross-spawn` reaches us only through `eslint` (dev; `pnpm why --prod` empty). GHSA-w3gc-668g-rf8f needs Windows, an unusual command form and untrusted arguments. 7.1.1 published 2026-11-28 23:09 UTC, 7.1.2 2026-11-29 03:57 UTC (fixes 7.1.0's `%~dp0` regression). Developer A: ignore it for now, pin 7.1.2; posted 7425298725.
- **AI model (Developer A, 2026-12-05): option 1.** No `:free` model is proven safe for real data (NVIDIA logs and may train; gemma can't take our settings; Baidu passes `data_collection: deny` only by OpenRouter's label, its own terms unread). AI off in production = `OPENROUTER_MODEL` unset; suggested a frontend build flag to hide the AI choice. Posted 7425476741.
- **Log:** Sessions 25 and 24 moved to the archive.
- **Answered on #1 (7424988528):** no transfer endpoint (decisions.md 2026-11-27); `DELETE /workspaces/{ws}` already gives the way out, frontend only. ETag: no GET varies by request header. No `expires_at` on exports, no explanation on `Run` for v1 (each would be a CR). Offered a `duplicate_key` count in `RunCounts` (CR) if they want it.

## Session 27 — 2026-12-03/04 (`D:\Projects\replora`): Phase 8 merged, AI planner tested with a real model

- **Merged (Developer A: yes), merge commits, approved at the head:** #221 `8e966fd`, #220 `2178353`. #220's first rebuild had the old `BASE_SHA` `1813375`; the second, 47206239854, had `8e966fd` and passed.
- **`main` `2178353`** (worktree `.wt-main`): 2718 passed, 13 skipped; drift 0; ruff clean. Every Phase 8 item is ticked except the gate line, so **#223** ticks G8 and adds the G8 and exports rows to `decisions.md`.
- **AI key and model:** a free-tier OpenRouter key works for every model. With `data_collection: deny`, only `baidu/ernie-5.5-flash-preview:free` answered. `nvidia/nemotron-3.5-super-vl`, `particle-1` and `lfm-3-1.7b` were refused by the data rule; the two `gemma-4` models and `flint` (2 names) can't take our request settings. Baidu's own policy was not read.
- **Task 6, T12.6 (made-up data, no samples):** `uv run python -m scripts.eval_planner`: **19/20 valid**; `en-03` had no answer from the provider.
- **Found by reading the plans:** five valid plans had no report step (two of them gave only a `ComparisonReport` again on a repeat); `ar-11` had a tolerance nobody asked for. **Fixed (Developer A: yes), red first (3 failed):** a plan must have an `OutputFile` output; the prompt asks for a file and for no tolerance unless the request wants one. Rerun: **19/20 valid**, every valid plan has a report step, only the two prompts that ask have a tolerance; `en-07` didn't match the schema.
- **Full run with the fixes:** 2835 passed, 13 skipped; drift 0; ruff clean.
- **Limits:** "valid" isn't "good", and no plan was run. The tolerance rule is only an instruction to the AI. `en-10` still doesn't make `A-1` and `a-1` the same. One request in each run failed, so users will sometimes get the template.
- **Split into seven PRs** (2026-12-04) from worktree `.wt-p12` (git-excluded), with the backend code and contracts of `e9c8232`. At #229: 2835 backend tests passed, 13 skipped (SQLite); 597 frontend tests, typecheck and lint clean; drift 0. #229 adds placeholder AR/EN texts and `schema.d.ts`. Nothing merges before #223.
- **Frontend drafts read (notes posted, no tests run):** #217 HSTS is shorter than S-80 asks; #218 links to pages only in #219; #219 matches the backend on retention, deletion and exports, but its AI text must change before #229 is live, its list of collected data is incomplete, and the contact address was not found.
- **End of session:** Developer A ended it until the frontend replies on the open PRs. CI green on #222–#230; no reviews; no #1 comment after 7394037274; `main` `bc8175b`. Phase 13 was discussed, not started.
- **Plan ticks:** Phases 0–7 are all ticked; Phase 8 misses only the gate line (#223); Phase 12 is not ticked because nothing is merged.
- **Posted on #1:** 7393263058, 7394037274. **Log:** Session 23 moved to the archive.

## Session 26 — 2026-12-03 (`D:\Projects\replora`, `.wt-fix`): frontend requests, flaky test

Developer A said yes to merging #221 and #220, then ended the session while CI ran. **Nothing was merged.**

- **Read on #1:** 7375142535 (frontend approves #220 and #221; yes to the Change Request; yes to 90 days for exports) and 7376556027 (four PRs merged; asks for #137 again and for a fix to the flaky test).
- **#221:** closed and reopened twice. The first run had the right test merge but the old `BASE_SHA` `1813375`. The second, 47108561751, has both on `ac65f96` and passed. Approval kept, head unchanged.
- **#220:** not touched. Its CI is still on the old base.
- **#137 `abf9132`:** read the merge commit with `git show --remerge-diff`. It changes only two test files and keeps both sides. Nothing blocking. CI green (attempt 2). Developer A's approvals are at the old head `1db543e`.
- **Flaky test (#222 `330faa9`):** `test_forgot_password_answers_the_same_for_known_and_unknown_emails` failed on Postgres at 0.0678 s, with medians 0.083 s (known) and 0.015 s (unknown). It timed all known-email requests first, then all unknown ones, so a slow moment could hit one email only. It now alternates, 15 each; the 50 ms limit is unchanged.
  - Slow first requests (80 ms added): old test failed, new test passed. Only the known email slow: new test failed, as it must.
  - Measured with 200 alternating requests, 3 runs each: medians differ by 1.1–1.3 ms on SQLite and 5.7–9.8 ms on a temporary Postgres 17 (removed after).
  - Ruff clean, gitleaks clean. **The full local suite had not finished when the session ended; CI is the proof.**
- **Not proven:** what slowed the CI machine. **For P19.2:** `forgot_password` sends the email inside the request, and only for known emails, so a real sender would make the timing differ. Found by reading the code; not measured.
- **`.wt-fe`:** deletion was blocked by the safety check, so the folder is still there.
- **Not done:** merges, full run on `main`, G8, the `decisions.md` row, reviews of #217–#219, Phase 12 task 6 and its PRs.
- **Log:** Session 22 moved to the archive.

