# Replora — Session Log

**Read this file first at the start of every session.** Then continue from "Next step".
Add one entry per session, newest at the top. For each step, record what was done, the commands run, the results (pass/fail counts) and the decisions made. **Keep this file short:** when a session is more than 3 sessions old, move it to `session_log_archive.md`.

> **Start here (next session). Claude: before anything else, ask Developer A to run these commands in PowerShell, one at a time, and paste the output. Don't start any work until they have.**
>
> ```powershell
> cd D:\Projects\replora
> git fetch --all --prune
> git switch docs/session-20-log
> git pull --ff-only
> git status --short
> gh pr list -R kzazzco2009-hub/replora --state open --limit 200
> ```
>
> `git status --short` must print nothing. If #177 has merged, use `git switch main; git pull --ff-only` instead of the log branch. Then read "Current status" (below), and Session 23, and continue from "Next step".

---

## Current status
| Item | Value |
|---|---|
| Phase | **8 (API and worker).** P8.8 and T8.10 are ticked. All the Phase 8 work is written: T8.1, S‑50, S‑52 in #213, S‑16 in #214, the failure reason in #215; S‑51 was covered already. Left: merge them, tick T8.1 and S‑16, then **G8**. Gates passed: G0–G7 (backend). I1, I2 are the frontend's. |
| Last full run | #213 `89d446c`: **2691 passed**, 13 skipped. #214 `4e7bd99`: **2665 passed**, 13 skipped; frontend 566 passed. #215 `2e4b336` (on #214): **2667 passed**, 13 skipped. The three have not been run together. |
| `main` | `6a49a1f` when #212 merged. **The backend stack and #210 (`e48af5e`), #211 (`dc26bdd`), #212 (`6a49a1f`) are in.** |
| Open PRs (backend) | **#213** `89d446c` (base `main`, CI green), **#214** `4e7bd99` (base `main`, CI green, Change Request `FILE_INTEGRITY`), **#215** `2e4b336` (**base #214**, CI green), log PR **#177** (its GitHub "APPROVED" is from older heads). **None is approved at its head.** |
| Merge method | Standing go (Developer A, 2026-12-01): merge each stack PR once the frontend approved it **at its head** and the 5 required checks are green **against `main`**. The owner turned off stale-approval dismissal for the run (#1 7320546221). **After a base merges, GitHub retargets the child but may not rebuild its test merge:** wait until the PR's `merge_commit_sha` has the `main` tip as first parent (close/reopen the PR to trigger it), then close/reopen once more for the CI run that counts, then `gh pr merge <n> --merge --match-head-commit <sha>`. The owner re-enables dismissal and sets squash-only once the frontend stack is in too. |
| Waiting on Developer A | Nothing now. Later: approve #121, #204, #205, #208, #209 after the frontend's fixes, and #181, #185, #188 once updated and green. Approved at head on 2026-12-02 (checked): #162–#169, #171–#175. #195, #196 are approved but red. Then **G8**. |
| Waiting on frontend | Approve #177, #213, #214, #215 at their heads. AR/EN texts for `FILE_INTEGRITY` (#208's parity test needs the code). Fixes for #121 (first in its stack), #204, #205, #208, #209, the sign-in/MFA forms and the upload 409 (#1 7342939925). Update #181, #185, #188, #195, #196 from `main` (`pnpm audit`). Land its stack with merge commits (**Developer A said yes, 2026-12-02**), each approval at the head. Afterwards the owner sets squash-only and stale-approval dismissal back. |
| Next step | 1) Read #1 after id **7344900144**. 2) Check reviews at head; merge #213, then #214, then #215, then #177, with checks rebuilt on the current `main` each time (Merge method row). 3) Tick S‑16 (`security.md`) and **T8.1 (Developer A said yes, 2026-12-02: tick it with a note that the 7 saved-workflow endpoints are 501 until Phase 13)**. 4) Full run on `main`, phase checklist (`security.md`, `plan.md` §4), then stop for **G8**. 5) Real email sender (D4: Resend; P19.2): until it exists, don't deploy new `main` to staging; it won't start. |
| Blockers | None. |

**Resume on any machine** (PowerShell, `D:\Projects\replora`):
1. `git fetch --all --prune; git switch docs/session-20-log; git pull --ff-only` (the log lives there until #177 merges), then read this section.
2. Code: `git switch main; git pull --ff-only`. `pnpm install --frozen-lockfile; cd backend; uv sync --locked; uv run pytest -q; uv run python -m app.export_openapi --check; cd ..`
3. `gh pr list -R kzazzco2009-hub/replora --state open --limit 200`, plus the new #1 comments (id > 7344900144).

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
| 8 API + worker | 9/9 | 9/10 (T8.1 left) | 2/6 (S‑17, S‑53) | ☐ |
| 9 FE foundation | 5/8 (P9.4, P9.5 ticked in #160) | 0/9 | 0/5 | ☐ |
| 10 FE core flow | 0/10 | 0/11 | 0/2 | ☐ |
| 11 UX + a11y | 0/5 | 1/7 | — | ☐ |
| 12 AI planner | 0/5 | 0/6 | 0/5 | ☐ |
| 13 Replay | 0/4 | 0/4 | — | ☐ |
| 14 Formats A | 0/5 | 0/6 | 0/2 | ☐ |
| 15 Formats B | 0/5 | 0/4 | 0/2 | ☐ |
| 16 Formats C | 0/4 | 0/4 | 0/1 | ☐ |
| 17 Hardening | 0/8 | 0/8 | all | ☐ |
| 18 Supabase | 0/8 | 0/7 | 0/4 | ☐ |
| 19 Vercel | 0/8 | 0/8 | 0/8 | ☐ |

## Moved to the archive
**Decisions log** (2026-11-23/24) and **Recorded versions** (P0.1): see `session_log_archive.md`. Current decisions are in `decisions.md`, and current versions in the lockfiles. Sessions 1–17 are in the archive too.

---

## Session 23 — 2026-12-02 (`D:\Projects\replora`): backend stack in, two security fixes, frontend reviews

**Phase 8 checks (Developer A: go ahead; `FILE_INTEGRITY` approved):**
- **T8.1:** a recorder over the suite (2654 passed, fuzz left out) listed every endpoint's statuses. Added the malformed-id 422 tests and the 401 for `DELETE /auth/me` (#213). Routes whose only input is `ws_id` answer 404 to a bad one. Not ticked: 7 saved-workflow endpoints are 501 until Phase 13.
- **S‑52:** 7 missing audit events added, red first. **S‑50:** test added. **S‑51:** covered already. Ticked in `security.md` (#213).
- **S‑16 (#214):** nothing was verified on read. Red: a changed input still SUCCEEDED; a missing or deleted one raised out of the worker (job never finished). Fixed.
- **Found:** a FAILED run's reason was in no API response. **Fixed in #215** (Developer A: yes), red first: `GET /runs/{id}` also lists the nodes that failed (`FAILED`, `error_code`) or were skipped (`SKIPPED`), from the run's issues. Only the code is shown, not its params. `openapi.json` unchanged.
- **Limit:** a signed download goes straight to storage, so it isn't verified.
- **Approvals:** Developer A's 13 were missing at first; after a `gh pr review` loop all 13 are on GitHub at their heads. The #1 replies and reviews were last read just before this entry: nothing new after 7344900144.

**Later the same day (Developer A: "yes go ahead"):**
- Frontend (#1 7342939925) approved #210 `379d8df`, #211 `6a06736`, #212 `414480a`. Merged with merge commits: #210 `e48af5e`; #211 `dc26bdd` (CI 46868305388 green on `e48af5e`); #212 `6a49a1f` (CI 46869179910 green on `dc26bdd`).
- Frontend questions answered: T8.2's note in `testing.md` was stale (the frontend dropped those fixtures in 7311072454), corrected; no entrypoint passes a real mailer yet, added to P19.2 in `plan.md`.
- Developer A agreed to merge commits for the frontend stack. No local tests run: docs only.
**Read:** #1 after 7329903475: D9 agreed with Vercel Pro and the 10-minute check (7338728173); the frontend's merge-commit proposal (7338658181); #177 not re-approved at `adab08f`.
- **Merged (Developer A's go):** #192 (`373e4ef`) and #193 (`f366245`), each approved at its head, CI green against the current `main`. #192's red Frontend check had tested the old base `18e939c`; it passed after the rebuild.
- **#210** (S‑34): `complete` more than 10 minutes after the intent gives 409 `INVALID_STATE_TRANSITION`; no new code. Red first (200). Drift 0. The Supabase URL still accepts a PUT for 2 hours, and late bytes stay until the 30-day purge.
- **#211:** D9 row, merge-method row; ticks P8.8 and T8.10.
- **#212** (P8.8 finding 2): `create_app` refuses production without an email sender. Red first (`DID NOT RAISE`). **Effect:** `app/vercel.py` passes none, so a new staging deploy won't start until a sender exists.
- **Reviews by reading the diffs (comments only; approvals are Developer A's):** #121, #162–#169, #171–#175, #181, #185, #188, #204, #205, #208, #209. Nothing blocking. Follow-ups: no error shown when a request never reaches the server (#121, #172, #204); #204 sends users to sign-in on any `/auth/me` error; #175's error shows behind its dialog; #181 and #204 both add `invitations.ts` and an `invitations` message section; the pages use `memberships[0]` only.
- **Checked:** the live ruleset requires `Contract freeze (v1)` and `Backend on Postgres 17`, and stale-approval dismissal is still off.
- **Note:** Developer A interrupted the command that posted the last nine review notes, but they had all reached GitHub; none was posted twice.
- **Posted on #1:** 7341199150 (stack in, #210–#212, #177 on hold).
## Session 22 — 2026-12-01/02 (`D:\Projects\replora`): the stack merges, P8.8 measured, frontend reviews
**Read:** #1 after 7311186264: merge commits agreed (7311244777), #77–#187 approved at heads (7311356357), review of #189–#193 (7311430802), #119 and #183 merged, owner disabled stale-approval dismissal for the run (7320546221), #204–#206 for review.
- **Merges (Developer A's standing go), all with merge commits, each with the frontend's approval at its head and the 3 required checks green:** #77, #78, then #79–#91, #93–#116, #123–#132, #134, #159, #161, #176, #178 (loop 1); #180, #182, #184, #186, #187, #189, #190 (loop 2, fresh CI against `main`); #191. `main` = `3be1c71`.
  - **Found:** a retarget after a base merge dismissed the child's approval (#78, same head) while `dismiss_stale_reviews_on_push` was on; the owner turned it off for the run.
  - **Found:** #180's first fresh CI tested `Merge 309a3f8 into c403f70` (the old base, from the job's checkout log) and failed the parity test; GitHub hadn't rebuilt the test merge. Recipe now in "Merge method". #182 needed a close/reopen to trigger the rebuild at all.
  - **Mistakes:** loop 1's first run used `$R` for the repo and `$r` for a review (same variable in PowerShell): nothing merged, rerun. I wrongly reported that `main` had lost #183's mapping (a bad `git grep`); reading the file showed it was there.
- **#191–#193 rebased** onto #190 (`31750e3`): range-diff 3/3 `=`, identical patch-ids, suite **2647 passed**; pushed with leases; frontend approved.
- **#192 fix** (`86a4763`, frontend review): `next_step` logs `next worker step not started` for any `OSError` but a timeout, and the executed step returns normally. Red first (3 cases raised); worker tests 12/12; full suite **2651 passed**, drift 0.
- **#193 script fixes** (`710149d`, `63431bb`, `38b7d41`): bypass checked first and `RESULT pooler` only after a 200 login (the first run printed a "pooler" line for Vercel's 401); secrets from `P88_BYPASS`/`P88_WORKER_SECRET`; a non-200 kick stops at once; `--chain-only`.
- **P8.8 Part C–E with Developer A:** see "P8.8 spike: results". D4 first failed: the kick got 404 from `_guard` (GET on the route gave 405, so it was mounted): the typed `WORKER_SECRET` differed from the stored one; rotated, redeployed, passed. **T8.2 ticked** (agreed with the frontend, 7311072454). **T8.10:** every measured item passes; it ticks with the D9 row ("the D9 decision is recorded").
- **Mistake:** the first `vercel deploy` went to production (Vercel's first-deploy rule) and was public without env vars; Developer A removed it within minutes. Recovery: `--prod --skip-domain`, then previews.
- **#180 duplicate dropped:** my `BODY_TOO_LARGE` frontend commit `e79bd9b` was never pushed; #183 covers it.
- **Frontend reviews (comments, approvals are Developer A's):** #195, #196, #205, #206, #194 fine; **#204 blocking**: the page is `/invitations/accept` but the email links `/invite?token=…` (`decisions.md` 2026-11-27). #195/#196 red only on `pnpm audit` (`cross-spawn`, fixed on `main` by #179). Developer A approved #120; their approvals of #194–#196 and #206 didn't reach GitHub.
- **Posted on #1:** answers (#191 raw PUT and CORS, #192, #204 codes: 400 `TOKEN_INVALID`, 403 `PERMISSION_DENIED`, no 409) 7326951317; everything pending 7327145961; merge status 7329471469; Phase 9–11 status for them to check 7329802055; P8.8 results and D9 7329903475.
- **Local cleanup:** 71 merged branches deleted (each tip equal to its merged PR head).

## Session 21 — 2026-12-01 (`D:\Projects\replora`): stack rebased onto `main`, #178 Postgres fix, S‑53 body cap, frontend requests
**Read:** #1 7304998804 (frontend: #170 merged as `b4cae41`; #118 merged `main` in as `0f399dc`; a new cross-spawn advisory → #179) and their #178 review 7305034303 (the draft ETag fails on Postgres).
- **Stack rebase:** `git rebase --update-refs --onto origin/main f123066` (#72's pre-squash head) from `feat/p8.5-etag`, with no conflicts. **range-diff 81/81 `=`**; the log branch `--onto` gave 3/3 `=`. New top vs old top over `backend contracts .github docs` (minus `docs/frontend`): only #158 and #160 from `main`. Checks at the top: backend **2528 passed**, 12 skipped, drift 0, ruff clean; frontend typecheck OK, **496 tests**, `schema.d.ts` unchanged after `gen:api`; gitleaks clean. Pushed atomically with per-branch leases (58 branches + log), and every remote head equals the local one. Posted on #1 (7305391769).
- **#178 Postgres ETag. Root cause:** JSONB doesn't keep key order. The CI log showed `response.json() == created.json()` passing while the `ETag` differed. **Red first on SQLite:** a test re-orders the stored `drafts.draft` keys and expects the create `ETag` on GET; it failed (`"58988ba5…" != "5c101ea5…"`). It needs `flag_modified`, because SQLAlchemy skips the UPDATE for an equal dict. **Fix** `96a0fa8`: `_etag` hashes the draft with sorted keys. **Postgres 17 job green** at `6ea7a46` (the same fix before the rebase). Replied on #178 (7305278271).
- **Frontend requests:** #179 reviewed: cross-spawn is dev-only via eslint, and the "no Windows" wording should say "dev tooling only". #118 re-reviewed at `0f399dc` (`--remerge-diff`: `main`'s side in the 4 conflicting files, nothing dropped). **Developer A approved both.** #171–#175 reviewed with no blockers: the MSW samples should be `orders.csv` + `payments.json`, an admin should see no controls on another admin's row (the backend answers 403), and members never return 409. Status posted on #1 (7305278885).
- **#180 S‑53 part 1** (`feat/s53-body-cap` `9b9d118`, on #178): `BodyCapMiddleware`, 1 MiB per request body under `/api/`, storage PUT exempt; 413 `BODY_TOO_LARGE` (new code in `error-codes.json`, `api_contract.md` §1). Red first (422 instead of 413; `KeyError` in the catalogue test); a mutation check proves the streamed path is tested. Full suite **2537 passed**, 12 skipped; drift 0; gitleaks clean. **S‑53 not ticked:** per-user rate limits on drafts and runs are still missing (part 2).
- **#179 merged** (`c375960`, Developer A's go; approved at `8676855`, CI 4/4). The stack was rebased onto it while no PR had an approval at its head: **range-diff 83/83 `=`**, log 4/4 `=`; the only non-frontend change was `pnpm-workspace.yaml`; `pnpm audit` exit 0. Pushed atomically (59 branches).
- **#182 S‑53 part 2** (`feat/s53-rate-limits`, on #180): 30 drafts and 30 runs per user per hour on the P5.7 limiter; 429 `RATE_LIMITED` + `Retry-After`. Red first (4 failed). **Found while testing:** a route dependency counted before FastAPI reported 422s (and crashed the stub app with no caller), so `limits.spend()` is called in the route body after the 501 checks. **S‑53 ticked** (all four parts).
- **#73 squash-merged** (`619cdf9`; frontend approval at `8a068eb`, CI 4/4, Developer A's go). Rebased onto it: 83/83 `=`, log 6/6 `=`, non-frontend top byte-identical. Developer A gave a **standing go for merges** (approval at head + CI 4/4, in order) and decided to **propose merge commits** for the stack (#1 7307444704).
- **#184** (`fix/storage-put-once`, on #182), the frontend's review notes: single-use upload URLs (exclusive create; a second PUT gets 403 `TOKEN_INVALID`). **`compare_digest` on non-ASCII `str` gave a 500 in three places:** the storage token, the CSRF header, and **TOTP** (`OtpCode`'s `\d` accepts Arabic-Indic digits); all now compare bytes. An idempotent replay and an unknown `template_id` no longer spend budget; the body cap never replaces a started response. FastAPI's native `max_body_size` was tried and reverted (a declared over-size body gets `text/plain` 413; noted on #180). **Mistake:** the #180/#182 push ran in the same command as the review check; no harm (non-`main` bases keep approvals).
- **#74 squash-merged** (`b52c7e9`, approved at `aa80e4a`, standing go). Rebased: 85/85 `=`, log 8/8. Pushed (59 branches).
- **#186 P8.6** (on #184): `test_problem_audit.py`, an AST scan of every `ProblemError`/`ProblemDetails` code against the catalogue status, OpenAPI error media types, and framework errors at runtime; no violations (`app/storage`, outside the contract, excluded); a mutation (428 → 400) is caught. **#187 P8.7** (label `contract-change`): `API_VERSION` 1.0.0; CI job `Contract freeze (v1)`; `main.json` requires it. **Found:** the live ruleset lacks `Backend on Postgres 17`.
- **#189** (T8.5 + T8.8): a suite-wide leak scan (`tests/leaks.py`, wrapped into `TestClient.request` by `conftest.py`); **S‑17 ticked**. **Bug found:** the cursor was a looked-up row id, so deleting that row between pages gave 422; cursors now encode `(workspace, created_at, id)`. **#190** (T8.2): schemathesis 4.34 over 60 operations, signed in; **found 2 contract errors** (register and forgot 202 documented as JSON), fixed. A stale `frontend/.next` broke the typecheck hook; it was moved out (and is gone; a build cache).
- **P8.8 Part A done** by Developer A (see "P8.8 spike: where we stopped"). **Part B:** #191 SupabaseStorage + `prepare_threshold=None`; #192 `/api/internal/worker/step` and `/boot`, `app/vercel.py`, `vercel.json` (fra1), a 6-node run to SUCCEEDED in 7 steps locally (found: the router needed a tag); #193 the scripts. Full suite **2647 passed**. **Correction:** Claude's sandbox writes outside the repo don't reach the disk, so the steps file is in the repo root (git-excluded).
- **#75 squash-merged** (`09139f6`, approved at `7c6000b`, standing go); rebased in a separate worktree (Developer A was deploying in the main clone): 88/88 `=`, log 11/11; pushed 62 branches. **#191–#193 not rebased yet.** This dismissed #77's approval from the frontend's 12:23 batch.
- **Frontend (#1 7311072454):** re-approved at the post-#74 heads; #186/#187 fine; **no files/drafts/runs fixtures needed: T8.2 closes**; Arabic digits handled (#188). **Developer A's approvals on #119 and #183 never reached GitHub**; asked again. **Merge commits:** the repo setting is on, but ruleset 28143100 is still `[squash]`; asked the admin to add Merge (7311186264). Until then: no merges or rebases.
- **P8.8 C2–C4 done:** project `khaledelsaidhagar/replora-api-staging`, system env vars exposed, 12 Preview env vars set. Next: confirm the bypass secret (C3), then deploy (C5).
- **Session end (2026-12-01):** this log rewritten as the handover (Current status + "P8.8 spike: where we stopped"); a PowerShell double-quote bug had mangled earlier lines of this entry (backticks became control characters) and they were rewritten. Working tree clean; all branches pushed.
- **Log:** shortened. Sessions 1–17, the old decisions table and the recorded versions moved verbatim to `session_log_archive.md`.

## Session 20 — 2026-12-01 (`D:\Projects\replora`): registry and audit endpoints, frontend requests
**Read:** frontend #1 comment 7252913379 (2026-11-29). They merged #158, #160 and **#72 (squash, `bafe240`)** and retargeted #73 to `main`; they approved #159, #161 and the rest of the stack at its heads; they opened #170 for the red Frontend check.
- **#176** (`feat/p8.1-registry-endpoints`, on #161): finished Session 19's WIP `1f9b26b`. `GET /operations` (`REGISTRY.list()`), `GET /limits` (enforced limits plus the configured quota), both `public, max-age=3600`; `GET /workspaces/{ws}/audit` newest first, cursor-paged, `audit.read`. Commit `4d036ac`: a cursor from another workspace or not a UUID → 422 at `query.cursor` (the test fails when the workspace check is removed; restored); the workspace 501-stub test had an empty parameter set (skipped) and is removed. `openapi.json` and `schema.d.ts` unchanged after regenerating. Checks at `4d036ac`: ruff clean (194 files), drift exit 0, **2467 passed**, 12 skipped; gitleaks no leaks.
- **Frontend requests:** #118 re-approved at `413bb9a` (same head; now `APPROVED`/`CLEAN`). **#170 reviewed and approved** at `45916af`: its `PROBLEM_CODES` and `VALIDATION_CODES` equal the stack-top `contracts/error-codes.json` exactly; CI 4/4. **#108:** the failed Backend job was a pypi read timeout in pip-audit (log checked); re-ran it, Backend and Postgres green, Frontend red until #170 merges.
- **Session end:** all branches pushed (`feat/p8.1-registry-endpoints` `4d036ac`, `feat/p8.5-etag` `66e25df`, `docs/session-20-log`); working tree clean; handover file `D:\Projects\replora_handover_session20.md`.
- **Merge method:** the frontend squashed #72, so the merge-commit proposal (7228305154) is treated as dropped: squash one PR at a time, rebasing the stack after each. Said so on #1 (7303966877) and asked them to object if they disagree.
- Replied on #1 (7303966877) with all of the above.
- **#178** (`feat/p8.5-etag`, on #176), **P8.5 and T8.4 ticked**: `app/api/caching.py`, one ASGI middleware for GETs under `/api/`. `Cache-Control` defaults to `private, no-cache` (the registry keeps `public, max-age=3600`); a 200 JSON body gets an `ETag` (the route's own, else a body hash); a matching `If-None-Match` (list, `W/`, `*`) gets 304 with no body; errors carry no `ETag`. Red first: 10 new tests failed (`KeyError: 'ETag'`).
  - **Found while testing:** the draft `ETag` was its `plan_hash`, but a no-op PATCH drops the planner's `COLUMNS_DIFFER` warnings without changing it, so a 304 would serve a stale draft. It is now a hash of the whole `Draft` (for `If-Match` too); the test fails with the old tag. The frontend reads the header, so no change for them.
  - **Found while testing:** `test_the_run_keeps_its_plan_when_the_draft_is_edited` passed while its PATCH got 412 (an `If-Match` built from `plan_hash`); it now asserts 200. Tests use `web.draft_etag()`.
  - Told the frontend on #1 (7304265142): the draft `ETag` is opaque now, never built from `plan_hash`; #178 needs their review (shared `api_contract.md`).
  - Checks at `c6b16fb`: ruff clean (196 files), drift exit 0, **2480 passed**, 12 skipped (collected 2479 → 2492: 10 new tests + 3 module scans of `caching.py`); gitleaks clean. `api_contract.md` §1 states the rule (shared file, frontend review). Moved onto #176 with `git rebase --onto 4d036ac b565fec` (only `session_log.md` differs from the tested commit).
