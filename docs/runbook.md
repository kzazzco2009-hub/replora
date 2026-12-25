# Deploy and rollback runbook (P19.7)

How to ship a release and how to undo one. It covers the backend function and the frontend on
Vercel, and the database on Supabase. T19.6 drills it on staging: the previous build is back in
under 5 minutes, and a migration downgrade runs on staging.

## Rules that make rollback cheap
1. **Code first, schema rarely.** Rolling back a deployment never needs a schema rollback,
   because every migration is *additive*: new tables, new nullable columns or columns with a
   server default, new indexes. The previous build ignores what it does not know. Checked for
   0001–0014 (2026-12-10): no upgrade drops, renames or alters a column, and no added column is
   `NOT NULL` without a default.
2. **A destructive change ships in two releases** (expand, then contract): release N stops
   using the column, release N+1 drops it. The drop is then the only step that cannot be
   undone by redeploying, and nothing reads that column any more.
3. **Migrations run before the new build is promoted**, over the *direct* (session) connection,
   port 5432. The app uses the transaction pooler, port 6543 (P18.2). Migrations are excluded
   from the function bundle (`backend/vercel.json`).
4. **Every downgrade is tested:** `tests/integration/test_migrations.py` runs upgrade to head,
   downgrade to base and upgrade again on SQLite and Postgres 17 in CI (T4.1).

**Rehearsal of `0017` (2026-12-25):** the 2026-12-21 backup (at `0016`) was restored into a
temporary local Postgres 17. As `replora_owner`: upgrade to `0017`, `alembic check` clean,
downgrade to `0016`, upgrade again, about 2 s each. All six row counts and the runs were unchanged,
`replora_app` could write the new columns, and `rls_check.py`'s database checks found nothing.
Staging itself is still at `0016`: run the upgrade there before the next deploy (P19.8).

## Go-live: the first production setup (P19.2, P19.3, P19.8)
Done once, by Developer A, for the backend project `replora-api-staging` (it becomes production,
decision P18.1). The frontend project is the frontend's (P19.1). Production runs on Vercel Hobby
until the commercial launch (decision 2026-12-15).

**Before you start:** `main` holds the release and CI is green; the frontend's production origin
is known (`<FRONTEND>`, for example `https://replora.vercel.app`, no trailing slash); every value
below is in the password manager. Paste secrets only at a prompt, never into a command line (they
would stay in the PowerShell history). Work in `backend/`.

### 1. Production environment variables
Today all 16 variables are **Preview only**, so a production deployment would start without them.
Add each one to Production with `vercel env add <NAME> --environment production`, and paste the
value at the prompt. Use `--sensitive` for a Secret and `--no-sensitive` for a Config.

| Name | Type | Production value |
|---|---|---|
| `APP_ENV` | Config | `production` |
| `DATABASE_URL` | Secret | `postgresql://replora_app.<ref>:<password>@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require` (the app role, transaction pooler; the password URL-encoded) |
| `JWT_SECRET`, `MFA_KEY`, `WORKER_SECRET`, `CRON_SECRET` | Secret | the same values as Preview (the secrets are kept, decision P18.1) |
| `SUPABASE_URL` | Config | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | Secret | the `sb_secret_…` key |
| `SUPABASE_BUCKET` | Config | `replora-files` |
| `DATA_DIR` | Config | `/tmp/replora` |
| `APP_URL` | Config | `<FRONTEND>` (emailed links) |
| `ALLOWED_ORIGINS` | Config | `["<FRONTEND>"]` (JSON list; the browser's `Origin` reaches the API through the frontend's `/api` rewrite) |
| `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Secret | the Gmail sender (D4; `SMTP_HOST`/`SMTP_PORT` keep their defaults) |

**Not set in production:** `OPENROUTER_MODEL` and `OPENROUTER_API_KEY` (the AI planner stays off
in production, decision 2026-12-04), `RESEND_API_KEY` (after the commercial launch), `DEBUG`.
Check: `vercel env ls` shows the 15 names above with `Production`.

### 2. Database
1. Take a D12 backup (`docs/backups.md`) and note the Alembic revision (`alembic current`).
2. If `main` adds migrations, rehearse them on local Postgres 17 restored from that backup, then
   run them as `replora_owner` over port 5432 (Ship a release, step 4).
3. Check RLS and the roles: `uv run python scripts/staging/rls_check.py https://<ref>.supabase.co`
   (its docstring has the inputs). Every `RESULT` line says `none` or `[]`.

### 3. First production deployment
1. On a clean checkout of the release commit: `uv run python -m app.ocr.models`, then
   `vercel deploy --prod` (without `--skip-domain`, so the production domain is assigned).
2. Check the build: `vercel inspect <url>` shows `λ fastapi (… MB)` under 500 MB (NFR‑13) in
   `fra1`; `vercel crons ls` lists `/api/internal/cron/housekeep` (daily, P19.3).
3. Check the production domain from a plain terminal, **without** the bypass secret:
   `curl.exe -s -o NUL -w "%{http_code}" https://<production domain>/api/v1/health` gives `200`
   (production starts only with every secret in place, and, once Phase 16 is on `main`, the OCR
   models, so this proves both), and `/docs` gives `404`. A preview URL is still protected
   (`401`, or `302` to the Vercel login). If the production domain is protected too, set
   Settings → Deployment Protection to *Standard Protection* (previews only): the frontend's
   `/api` rewrite must reach production without a login.
4. The frontend sets `BACKEND_ORIGIN` to the production domain (no trailing slash; read at build
   time, so redeploy after changing it; a build without it stops, previews included), and `STORAGE_ORIGIN` to
   `https://<ref>.supabase.co`, then deploys (P19.1). Pages also read the API on the server from
   `BACKEND_ORIGIN`. The owner sets `LEGAL_OPERATOR_NAME`, `LEGAL_OPERATOR_COUNTRY` and
   `LEGAL_CONTACT_EMAIL` privately on the host, never on GitHub: a production build stops if one is
   missing (`docs/frontend/legal-content.md`).
5. **Check that the API sees each visitor's own address** (S‑26; Vercel's docs do not say what a
   project sees behind another project's rewrite). Sign in through the frontend from two networks,
   for example a PC and a phone on mobile data, then run
   `SELECT created_at, action, ip_hash FROM audit_events ORDER BY created_at DESC LIMIT 5`. The two
   sign-ins must have **different** `ip_hash` values. If they are equal, stop: five wrong
   passwords from anyone would block sign-in for everyone for up to 15 minutes, only three people
   an hour could register, and `client_ip` (`app/api/v1/auth.py`) needs a fix.
6. Smoke test through the frontend (T19.1), and point the uptime check at production: set the
   repository variable `UPTIME_URL` to `https://<production domain>/api/v1/health` (T19.8).

### 4. Close off staging (decision P18.1, S‑81, P19.8)
1. `vercel env rm DATABASE_URL preview`: no preview may reach production data from now on.
   Changes are tested locally and in CI.
2. Drop the `replora_test` database, and delete the staging accounts, runs, audit rows and bucket
   objects (take a D12 backup first).
3. Record the production URL, the deployment id and the Alembic revision in
   `docs/session_log.md`: they are the first rollback target.

## Ship a release
1. `main` is green in CI (all required checks), and the release's PRs are approved at their heads.
2. Note the current production deployment URL and the current Alembic revision
   (`uv run alembic current`, with `DATABASE_URL` set to the direct connection). That pair is
   the rollback target.
3. Back up first if the release has a migration: take a D12 backup (`docs/backups.md`; the Free
   plan has no Supabase backups), and rehearse the migration on local Postgres 17 restored from
   it (decision P18.1: there is no second project to rehearse in).
4. Migrate as `replora_owner` (S‑44; `replora_app` can't change the schema), over the session
   pooler, port 5432: `cd backend; uv run alembic upgrade head`, then `uv run alembic current`.
5. Deploy from the CLI (the Git repository is not connected to Vercel): in `backend/`, on a clean
   checkout of the release commit, run `uv run python -m app.ocr.models` (Phase 16: production
   refuses to start without the models), then `vercel deploy --prod`. A preview can also be
   promoted (`vercel promote <url>`). Never let a project's *first* deploy go out on its own:
   Vercel sends it straight to production, and in the P8.8 spike it ran public without env vars.
   Set the env vars and deployment protection first.
6. Smoke test (T19.1): `GET /api/v1/health`, sign in, upload, run, download.

## Roll back
**Decide in 5 minutes.** If the release causes 5xx errors or failed runs (the P19.5 alerts), roll
back first and debug afterwards.

1. **Code (always first):** Dashboard → Deployments → the previous production deployment →
   *Instant Rollback*, or `vercel rollback <previous-url>`. It is instant: there is no rebuild.
   Do it for the frontend and the backend project separately if both changed.
2. **Schema (only if the release's migration itself is the problem):** the previous build already
   runs on the new schema (rule 1), so this is rarely needed. Then, over the direct connection:
   `uv run alembic downgrade <previous revision>`. What a downgrade **deletes** (the data in
   them is lost):

   | Revision | The downgrade drops |
   |---|---|
   | 0018 | the `schedules` table: **every schedule people saved** |
   | 0017 | `run_nodes.rows_in`, `run_nodes.rows_out` (the row counts shown per step) |
   | 0016 | `replora_app`'s table rights and the `backend` policies: **the API stops working**; never on production |
   | 0015 | row-level security on every table (S‑40): a security regression; never on production |
   | 0014 | `workflows.run_id` |
   | 0013 | an index only |
   | 0012 | `workflows.draft_id`, `workflows.idempotency_key` |
   | 0011 | `audit_events.detail`, `drafts.sent_fields` (AI disclosure) |
   | 0010 | table `planner_usage` (the daily planner quota resets) |
   | 0009 | table `exports` |
   | 0008 | `runs.resolve_key` |
   | 0007 | `artifacts.source`, `artifacts.size` |
   | 0006 | `runs.approve_key`, `runs.file_ids`, `runs.definition`, `run_events.node_id` |
   | 0005 | `drafts.file_ids` |
   | 0004 | `files.rejection_code`, `files.members` (ZIP member lists) |
   | 0003 | `users.mfa_enabled_at`, `users.mfa_last_step` (users must re-enroll MFA) |
   | 0002 | table `used_refresh_tokens` |
   | 0001 | everything: never on production |

   Before a data-losing downgrade, take a backup (or note the PITR time) and get both owners'
   go.
3. **Data (last resort):** restore a D12 backup (`docs/backups.md`, drilled in T18.7) into a new
   database or a *new* Supabase project, check it, then point `DATABASE_URL` at it. Restoring in
   place also loses everything written since.
4. Write down what happened in `docs/session_log.md`, then fix forward with a normal PR.

## Secrets
Rolling back does not roll back env vars. A changed secret (`JWT_SECRET`, `MFA_KEY`,
`WORKER_SECRET`, `CRON_SECRET`) stays changed, so roll it back by hand only if the old build cannot
work with the new value. Secrets live only in Vercel and Supabase, never in git or chat.
