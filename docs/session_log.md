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
> `git status --short` must print nothing. **This file is newest on `feat/p12-ai-planner`** (a log branch with no PR; land it on `main` with a docs PR when convenient). Worktrees (all clean, pushed): `.wt-warn` #301, `.wt-plan` #300, `.wt-seed` #302, `.wt-email` #263, `.wt-smtp` #270, `.wt-ticks` #266, `.wt-p13`, `.wt-p14`, `.wt-p15` (stack tops), `.wt-chain` #267 (merged), `.wt-verify` (scratch, remove). Remove any you don't need with `git worktree remove <dir>`. Then read "Current status" and Session 32, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8 done. 12 done; G12 approved by Developer A (2026-12-06). 13: backend merged** (#246 → #251, `main` `3f8fefa`); G13 waits for the frontend's P13.4. **14: backend done** in drafts #252 → #262 (after G13; #301 is a prerequisite). **15: backend done** in drafts #272 → #281 (after G14). **17:** P17.2 in #266, P17.3 done, P17.5/P17.6 under way (#303, #305). **Progress:** `plan.md` on `main` **96/143** (67 %). |
| Last full run | Session 33: #306 `3184f95` **2947 passed**; #304 **2944**; #305 **2943**; #303 sweep 56 passed; #307 (sweep index) migrations + housekeeping 8 passed; its full local run was stopped for low memory, CI runs it. 13 skipped each. |
| `main` | `3f8fefa`. Merged in Session 32 (after the entry): G12 tick and Phase 13 #246 → #251. |
| Open PRs (backend) | **Need the frontend's re-approval at head:** #263 `e47eb10`, #270 `949a89b` (TLS fixed; old review still says changes requested), #266 `f41f98f`. **Need review:** #300 (P10.7 tick), #301 (warning CR), #302 (seed guard), #303 (IDOR sweep + workflows), #304 (2 connections per request), #305 (`RUN_TIMEOUT`, CR), #306 (`Run.draft_id` + save key, CR), #307 (sweep index, stacked on #306). Drafts: #252–#262 (14), #272–#281 (15). |
| Waiting on Developer A | 1) Approve frontend PRs (Claude can't approve). 2) Legal review of #218/#219. 3) Rotate staging secrets before Phase 18. 4) Optional: install semgrep and ZAP for the P17.5 scans (commands in Session 33). |
| Waiting on frontend | Re-approve #263, #270, #266; review #300–#307; AR/EN copy for `RUN_TIMEOUT` (#305); remove the cross-spawn audit ignores after 2026-12-06 03:57 UTC (P17.6); P13.4 for G13. |
| Next step | 1) Read #1 and the reviews. 2) Merge approved at head, in order: #263 → #270 → #266 → #300 → #301 → #302 → #303 → #304 → #305 → #306 → #307. 3) Tick P10.3 (#293), P10.9 (#287), P13.4 (#299), P17.2 (#266), P19.2 (#263/#270) when merged. 4) Rest of T17.6 (DB restart, storage timeout, memory guard, temp-dir quota) and the semgrep/ZAP runs. 5) P17.1 after Phases 14–15 merge (all formats). 6) Phase 14 after G13. |
| Blockers | None on the backend. G13 waits for the frontend. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch feat/p12-ai-planner; git pull --ff-only`, then read this section.
2. Code: `git switch main; git pull --ff-only` (Phase 14 stack top `feat/p14-9-pipelines` in `.wt-p14`; Phase 15 top `feat/p15-7-pipelines` in `.wt-p15`). `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (id > 7447926839, the Session 33 end state).
4. Worktrees (all clean, all pushed; one per open PR): `.wt-email` #263, `.wt-smtp` #270, `.wt-ticks` #266, `.wt-plan` #300, `.wt-warn` #301, `.wt-seed` #302, `.wt-idor` #303, `.wt-conn` #304, `.wt-watch` #305, `.wt-links` #306, `.wt-sweep` #307 (on #306), `.wt-p14` (Phase 14 top #262), `.wt-p15` (Phase 15 top #281). On another machine, recreate one with `git worktree add .wt-x <branch>`.
5. Merge order once approved at head with CI green: #263 → #270 → #266 → #300 → #301 → #302 → #303 → #304 → #305 → #306 → #307 (retargets to `main` after #306). Then G13 (frontend P13.4) → mark #252 → #262 ready → merge → G14 → #272 → #281.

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
| 12 AI planner | 4/5 in #259 (P12.5 frontend) | 6/6 in #259 | 5/5 in #259 | ☐ (needs P12.5) |
| 13 Replay | 3/4 in #251 (drafts) | 3/4 in #251 | — | ☐ |
| 14 Formats A | 5/5 written (drafts #252–#262) | T14.1–T14.6 tested (Excel + LibreOffice) | S‑38, S‑39 tested | ☐ |
| 15 Formats B | 0/5 | 0/4 | 0/2 | ☐ |
| 16 Formats C | 0/4 | 0/4 | 0/1 | ☐ |
| 17 Hardening | P17.2 (#266), P17.3 (#264) ticked in PRs; P17.5 backend part (#265) | T17.2 in #266 | Phase 17 notes in #265 | ☐ |
| 18 Supabase | 0/8 | 0/7 | 0/4 | ☐ |
| 19 Vercel | 0/8 (P19.2 mailer in #263) | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 and 19–26 are in the archive too.

---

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

## Session 32 — 2026-12-05/06 (`D:\Projects\replora`, `.wt-smtp`, `.wt-email`, `.wt-ticks`, `.wt-verify`, `.wt-warn`, `.wt-plan`, `.wt-seed`): merges, warning CR, reviews
Developer A: "yes go the 4 steps", then "merge the required PR … tick … answer on the frontend".
- **#270 TLS fix (`9c5ffbd`):** `smtplib.starttls()` without a context is `CERT_NONE`, no hostname check (proved on 3.14.10). Now `starttls(context=ssl.create_default_context())`; test red first. 2847 passed.
- **Local verification** (`.wt-verify`): `main` `4dc0454` + every approved head + #270 → backend **2914 passed**, 13 skipped, ruff clean, drift 0; frontend typecheck clean, **1180 passed**. Conflicts: #271 vs #263/#270 (`PRODUCTION_SECRETS`, final `("jwt_secret", "mfa_key")` + sender check), #264 vs #266 (`plan.md` ticks).
- **Merged** (merge commits, approved at head): #282 `824d67e`, #284 `822b3c1`, #269 `7263890`, #271 `8922f2c`, #277 `85b6cd5`, #264 `2e0fa54`, #265 `9511e75`, #267 `0ad515d`. `plan.md` on `main`: **93/143**.
- **Updated with `main`** (need re-approval): #263 `e47eb10` (keeps `resend_api_key`; #271's AI-off test passes the key), #270 `949a89b` (config identical to the verified state), #266 `f41f98f` (P17.2 + P17.3 ticked) + **`locust` pinned to 2.47.0** (`ea80a98`): 2.48.0 was 3 days old when added (7-day rule, frontend review).
- **#301 CR, warning acceptance:** plain warnings that stop a run get `params.options: ["continue"]`; `resolve` with it adds the code to `Node.accepted_warnings` (in the plan, new `plan_hash`, re-approval). Omitted when empty (`exclude_if`), so existing hashes are unchanged; TS type optional (`default_factory`). Red first incl. an API test. **2907 passed**, drift 0, schemas regenerated. Needed for G14.
- **#300:** P10.7 ticked (9 files, 114 frontend tests on `main`), saved workflows on home moved to P13.4.
- **Seed guard** (`fix/seed-refuses-production`): `app.seed` refuses production (frontend suggestion on #284).
- **Decided:** `draft_id`, `workflow_id`, `workflow_version` on `Run`: yes, a small CR stacked on #251 after G12 (DB already has both links).
- **Reviews** (approvals are blocked for Claude; Developer A runs them): #285, #286, #287, #288–#290, #292, #294–#298 fine; #291 fine (copy for `continue` needed); **#293 bug:** node warnings (`path: "rows"`) and review issues (`"nodes/1/rows"`) never dedupe → shown twice; **#297/#299:** `Select value={undefined}` (F3 again).
- **Blocked for Claude:** `gh pr merge` was refused once by the permission check before Developer A said "merge"; `gh pr review --approve` is refused.

## Session 31 — 2026-12-05 (`D:\Projects\replora`, `.wt-email`, `.wt-smtp`, `.wt-or`, `.wt-zipfix`, `.wt-p15`, `.wt-ticks2`): email decided and tested, Phase 15 written, ZIP crash found

- **D4 (hosting and email):** Vercel `*.vercel.app` only, no domain. Gmail SMTP from a dedicated account with an app password until commercial launch, then Resend on our own domain plus Vercel Pro. The frontend agreed (#1 7436834309). Docs: #269.
- **Mailer:** `SmtpMailer` + `mailer_of` (Resend, else SMTP, else none; production refuses to start without one) in #270, stacked on #263. 2846 passed.
- **Proof:** a probe Vercel function reached `smtp.gmail.com:587` (EHLO 250, STARTTLS 220, 0.09 s); the probe project was deleted. A real test email with an Arabic subject arrived in the Inbox. Vercel Preview env holds `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` as secrets; `EMAIL_MODE` was removed.
- **#271:** `OPENROUTER_API_KEY` is required only when `OPENROUTER_MODEL` is set (AI off in production). 2837 passed.
- **Merged** with merge commits: #250 (`9bb6ee9`), #256 (`1bfdac9`), #259 (`df04ff9`). #246 skipped (draft). The frontend merged #268, #238, #239 (P12.5 done).
- **ZIP crash (#277, from `main`):** fuzzing found that a crafted ZIP (negative seek offset, non-UTF-8 name) made `complete` return 500. `zip_safety` now catches `ValueError` and `OSError` too; 3 tests incl. a seeded 3,000-case fuzz. 2838 passed. Phase 14 `detect._zip` had the same gap; fixed on the Phase 15 stack.
- **Phase 15 (all drafts, stacked on #262):** #272 design (`docs/formats_b_design.md`), #273 CR (`pdf`, `docx`, `pptx`, `FILE_LEGACY_OFFICE`, 15 codes; frontend copy), #274 detection (`pypdf` 7.2.0 only new dependency), #276 `parse_pdf`, #278 `parse_docx` + `document_table`, #279 `parse_pptx` + `presentation_text` + `presentation_table` (4,000-deck fuzz: 0 crashes), #281 `text_lines`, document chains in the TemplatePlanner, templates `extract_text` and `extract_table` (AR + EN copy), one end-to-end pipeline per format. Top: **2921 passed**, 13 skipped; frontend 676 passed. D5 was already decided (DOC/PPT refused with conversion guidance).
- **Progress report** sent to the frontend (#1 7437381182). Their Phase 9–11 report came back (7437633976); P9.6, P9.8, P10.2, P12.5 ticked in #282.
- **Frontend questions to answer** (7437633976, 7438023538): P10.6 wording, P10.9 Help page, `app.seed`, locale prefix in email links, a single command for API + worker.

- **Later in the session:** merged the frontend's #240 (`f552f83`), #216 (`8542c1a`), #208 (`209ee0b`), #204 (`d67eefa`), #205 (`1b0cef9`), each approved by Developer A at its head, checks 6/6. `plan.md` on `main`: 86/143 ticked; #282 adds P10.6 (reworded to a server-paged preview, as the frontend proposed) and P10.10. Answered the frontend on #1 (7438587356): P10.9 gets a settings action; P10.7 asked (saved workflows on home wait for Phase 13); G12 confirmation asked. **#284:** `app.seed` (verified demo user `demo@example.com`, sample files, idempotent), `app.dev` (migrate + API + worker), and email links with `/{locale}/`; 2844 passed, plus a manual run on a scratch DB (health 200, worker housekeeping, clean stop). Reviewed #275 (fine) and #280 (notes posted).

- **Cleanup:** merged #275 (`dcec758`), #280 (`a6ba5d7`). Removed worktree `.wt-docs` and 10 local branches merged into `main`. The remote has no stale backend branches (auto-delete on); asked the frontend to delete `docs/frontend-plan-ticks-p9-6` (closed #209). Sent the frontend every open PR by phase with what each phase needs (#1 7438632887).

- **Merged** #200 (uvicorn), #198 (hypothesis; rebased by Dependabot for the two newer required checks), and the frontend's #283 (P10.8 golden-flow e2e, reviewed: test timeout vs. run wait and an out-of-repo reference go into their F1 fix PR). Asked the frontend to approve #282 (G12). Nothing on the frontend waits on the backend except #282/G12 (Phase 13 integration) and the owners' legal review of #218/#219.

- **End of session:** final state sent to the frontend (#1 7438879370). No conflicts on any open PR. Nothing new to tick on `main` beyond #282. All worktrees clean and pushed.

## Session 30 — 2026-12-05 (`D:\Projects\replora`, `.wt-p14`, `.wt-chain`, `.wt-ticks`): Phase 12 merged, Phase 14 written, mailer

- **Phase 12 chain merged (Developer A: "yes merge them"):** #224 `f371c01`, #225 `0a6f7c8`, #227 `717e6e3`, #226 `e68c8d0`, #228 `664b4be`, #229 `c98ef98`, #230 `d07d39c`. Each was approved at its head with the 5 checks green. **Why the script never merged:** its wait compared `pulls/{n}.base.sha` with the `main` tip, and that never refreshed; after a fix, CI still tested `refs/pull/224/merge` = "Merge b0f1df9 into 09e7f22" (an old base) after every reopen, so it looped. Instead, verified locally: `main` `ab45006` + `c6f56ee` → backend **2835 passed**, 13 skipped, ruff clean, drift 0; frontend **751 passed**, typecheck clean.
- **Phase 12 ticks: #259** (`docs/tick-phase-12`). On `main` `d07d39c`: the 7 Phase 12 test files, **215 passed**; `pnpm build` then a grep of `.next` for `sk-or`/`OPENROUTER`: **0 hits** (S‑74). T12.6: 19/20 recorded in #230.
- **Frontend steps finished on `main`, ticked in #256:** P9.7 (#118–#122, #135–#137, #206; 11 files, 92 tests), P10.1 (#138–#141), P10.4 (#146–#148), P10.5 (#151–#153; run-events/progress/actions 33 passed); full frontend at `21acbdf` **820 passed**. Not ticked: P10.3 (issues not mapped to nodes), P10.6 (no virtualized table), P10.7 (#236/#237 open), P10.9 ("reopen from Help" not found).
- **Phase 14 (Developer A's exception, "finish phase 14"), test-first, worktree `.wt-p14`:**
  - #252 design `docs/formats_design.md` (updated at the end to match what was built). #253 **CR**: `DetectedType` + `xlsx`/`xls`/`xml`/`txt`; rejections `FILE_MACROS`, `FILE_ENCRYPTED`, `FILE_UNSAFE`; 20 operation codes (incl. `SHEET_INVALID`, `XML_ELEMENTS_IGNORED`, `XLSX_CHARACTERS_REMOVED` added later); the 3 rejection texts AR/EN in the frontend (parity test) and `use-upload-queue.ts` typed from the schema. FE 674 passed.
  - #254 detection: XLSX in a ZIP (macros → `FILE_MACROS`; workbook through the ZIP limits), XLS via `xlrd` (encrypted → `FILE_ENCRYPTED`), XML via `defusedxml` (DTD/entities → `FILE_UNSAFE`), TXT vs CSV; deps `openpyxl` 3.1.5, `xlrd` 2.0.2, `defusedxml` 0.7.1, dev `xlwt` 1.3.0. 23 tests.
  - #255 `parse_txt` (16 tests, T14.1). #257 `parse_xlsx` (21 tests, T14.2; the 1,000,000-cell test ~11 s). **Finding:** read-only `openpyxl` trusts the sheet's declared `<dimension>` and silently returned 1 cell of 7×3; `reset_dimensions()` fixes it (mutation-checked). #258 `parse_xls` (12 tests, T14.3; formulas found by walking BIFF `FORMULA` records). #260 `parse_xml` (20 tests, T14.4; nested elements flatten to dotted names). #261 `export_xlsx` (6 tests, T14.6): **Excel check via COM**: opens, all 12 cells `HasFormula=False` with the `'` prefix; LibreOffice not installed. #262 drafts and templates on the new formats + one end-to-end pipeline per format (6 tests).
  - **Behaviour to know:** any warning stops a run at `NEEDS_REVIEW`; a warning has no `options`, so `/resolve` can't move it on; only `review_policy.on_warning: continue` does. Raised to the frontend.
  - Full suite at `9bc2a92`: **2840 passed**, 13 skipped; drift 0.
- **#263 P19.2 mailer:** `ResendMailer` (stdlib `urllib`, injectable send), `RESEND_API_KEY` in `PRODUCTION_SECRETS`, `MAIL_FROM`, `app/vercel.py` uses `mailer_of(settings)`. 5 tests red first; full suite 2840 passed.
- **P17.3:** not started; Docker Desktop is installed, but its engine isn't running.
- **Free Models Router (`openrouter/free`):** picks a random free model per call; doesn't end in `:free` (S‑74 rule) and its data policy can't be known per call. Not usable; AI-off stands.
- **Frontend:** no reply since 2026-12-04 22:22 UTC. Posted the state, requests and issues: #1 7427183218, 7429090950; #253 7427617301; #256 7429083060.
- **Later the same day (Developer A: "go with the next 3 steps", then "docker started", "LibreOffice installed", "start any other steps without my permission"):** no frontend reply; nothing approved to merge.
  - **T14.6 LibreOffice:** headless convert of an `export_xlsx` file to CSV: `=HYPERLINK(..)`, `@SUM(A1)`, `+1`, `-2` stay text. Comment on #261 (7434489732).
  - **#264 P17.3:** full suite on Postgres 17 with `pg_stat_statements` (2836 passed, 12 skipped) → top queries; seeded 200k runs, 1M nodes, 1M events, 500k audit rows; `EXPLAIN ANALYZE`: all indexed, **no missing index**. The expired-approvals sweep scans `ix_runs_ws_state` in full (2.3 ms warm); a partial index is noted for later. Scripts in `backend/scripts/query_review/`.
  - **#265 P17.5 backend:** pip-audit + `pnpm audit` clean; semgrep 0 findings (backend 237, frontend 107 files); `p/bandit`: 3 known B310 `urlopen` sites, accepted. ZAP API scan (Docker): 0 FAIL / 117 PASS / 3 WARN → `NoSniffMiddleware` (6 tests red first), CSRF cookie without HttpOnly by design (S‑25), CORP deferred to P19.4. New `test_idor_sweep.py`: 43 passed, mutation-checked (5 failures). Notes in `security.md` (Phase 17).
  - **#266 P17.2:** `uv add --dev locust`; `backend/scripts/load/` (setup, locustfile, pipeline timing); report `docs/reports/p17-2-load.md`. Results: NFR‑1 GET p95 110–160 ms at 50 users, NFR‑7 0 / 8,775 errors and 567 cross-workspace probes all 404, NFR‑2 3.3 s, NFR‑3 parse 1.3 s and peak 401 MiB. **Lessons:** run the server on Linux (Docker, `ghcr.io/astral-sh/uv:python3.14-bookworm-slim`); Windows ran out of ephemeral ports (10048) because **every request opens 3 DB connections** (caller, access check, handler) with `NullPool`. Always set `JWT_SECRET` for multi-worker runs (otherwise each worker has its own key → 401s).
  - **#267:** `RunNode.started_at` was never written; `Done.seconds` (monotonic) → `started_at = finished_at − seconds`. Red first; full suite 2836 passed.
  - Docker containers, network and temp data removed. Frontend update: #1 7434492149.
- **Hook lesson:** a staged file that fails ruff blocks the whole commit; the pre-commit hook rejected two commits, and the branch switch carried the staged changes along (nothing lost). Commit each branch's files alone.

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
