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

## Ship a release
1. `main` is green in CI (all required checks), and the release's PRs are approved at their heads.
2. Note the current production deployment URL and the current Alembic revision
   (`uv run alembic current`, with `DATABASE_URL` set to the direct connection). That pair is
   the rollback target.
3. Back up first if the release has a migration: confirm today's Supabase backup exists
   (Dashboard → Database → Backups). With PITR, note the time instead.
4. Migrate: `cd backend; uv run alembic upgrade head` (direct connection, port 5432).
5. Deploy: merging to `main` builds a preview, then promote it
   (`vercel promote <url>`, or Dashboard → Deployments → Promote). Never let a project's
   *first* deploy go out on its own: Vercel sends it straight to production, and in the P8.8
   spike it ran public without env vars. Set the env vars and deployment protection first.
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
3. **Data (last resort):** restore from a backup or PITR into a *new* Supabase project, check it,
   then point `DATABASE_URL` at it. Restoring in place also loses everything written since.
4. Write down what happened in `docs/session_log.md`, then fix forward with a normal PR.

## Secrets
Rolling back does not roll back env vars. A changed secret (`JWT_SECRET`, `MFA_KEY`,
`WORKER_SECRET`, `CRON_SECRET`) stays changed, so roll it back by hand only if the old build cannot
work with the new value. Secrets live only in Vercel and Supabase, never in git or chat.
