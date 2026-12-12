# Query review (P17.3)

Repeat this review on staging Supabase in Phase 18 (P18.3) and whenever a migration adds a query path.

## How to run
1. Start a throwaway Postgres 17 with statement stats:
   `docker run -d --name replora-p173 -e POSTGRES_USER=replora -e POSTGRES_PASSWORD=replora -e POSTGRES_DB=replora_test -p 55432:5432 postgres:17 -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track=all`
2. Find the most-called queries: `$env:TEST_DATABASE_URL='postgresql://replora:replora@localhost:55432/replora_test'; uv run pytest -q`, then `create extension if not exists pg_stat_statements` and read `pg_stat_statements` grouped by query text. The tests reset the schema, so recreate the extension before you read it.
3. Migrate a clean schema: `$env:DATABASE_URL='postgresql+psycopg://replora:replora@localhost:55432/replora_test'; uv run alembic upgrade head`.
4. Seed it: `Get-Content scripts/query_review/seed.sql -Raw | docker exec -i replora-p173 psql -U replora -d replora_test -q`.
5. Explain: `Get-Content scripts/query_review/explain.sql -Raw | docker exec -i replora-p173 psql -U replora -d replora_test -q`.

## Seeded volumes
10k users and workspaces, 20k sessions, 200k runs (one busy workspace holds 20k), 1M run nodes, 1M run events, 200k files, 400k artifacts, 500k audit events, 50k jobs, 100k rate-limit rows, 50k workflows (the busy workspace holds 5k) with 150k versions.

## Result (2026-12-05, Postgres 17, `main` `95d267c`)
All the top queries use an index, and **no index is missing**.

| Query | Plan | Time |
|---|---|---|
| Run, user, session, file, artifact, membership by id | primary or unique key | 0.04–0.08 ms |
| Rate-limit row, user by email, run by idempotency key | `pk_rate_limits`, `uq_users_email`, `uq_runs_ws_idem` | 0.05–0.09 ms |
| Nodes of a run, one node, events after `seq` | `uq_run_nodes_run_node`, `uq_run_events_run_seq` | 0.12–0.14 ms |
| Runs, files and audit pages (`created_at DESC, id DESC`) | backward scan of `ix_*_ws_created` | 0.07–0.75 ms |
| Run outputs | `ix_artifacts_run_id` | 0.08 ms |
| Job claim (`FOR UPDATE SKIP LOCKED`) | `ix_jobs_status_run_at` OR `ix_jobs_locked_until` | 0.9 ms |
| My workspaces, my active sessions | `ix_memberships_user_id`, `ix_sessions_user_id` | 0.07–0.08 ms |
| Non-deleted files of the busy workspace (18k rows returned) | `ix_files_ws_created` | 6.5 ms |
| Expiry and retention sweeps (files, artifacts, audit) | `ix_files_expires_at`, `ix_*_created_at` | 28–78 ms for 6k–154k rows |
| Expired approvals sweep (`state` + `state_since`, all workspaces) | full scan of `ix_runs_ws_state` (368 pages) | 2.3 ms warm, 13.6 ms cold |

The approvals sweep was the only query that read a whole index; its cost grew with the total number of runs (about 0.1 s at 2M runs). Migration 0013 adds the partial index `ix_runs_awaiting_since` on `state_since WHERE state = 'AWAITING_APPROVAL'`, so the sweep reads only the runs that await approval. Confirm its plan in the P18.3 re-run on staging.

## Re-run for T17.4 (2026-12-06, Postgres 17.12, `main` `ae824e5`, migration `0013`)
Steps 1, 3, 4 and 5 above; step 2 was not repeated, since the query list is the one above plus the Phase 13 workflow queries. **30 queries, 0 sequential scans.** Every plan in the table above is unchanged, and:

| Query | Plan | Time |
|---|---|---|
| Expired approvals sweep | **`ix_runs_awaiting_since`** (migration 0013), 1,396 matching rows only | 15.4 ms (was a full `ix_runs_ws_state` scan) |
| Workflows page (`deleted_at IS NULL`, `created_at DESC, id DESC`) | backward scan of `ix_workflows_ws_created` | 0.14 ms |
| Workflow by save key (`Idempotency-Key`, migration 0012) | `uq_workflows_ws_idem` | 0.12 ms |
| Versions of a workflow | `pk_workflows` + `uq_wfv_workflow_version` | 0.15 ms |
| Workflows name search (`q`, `ILIKE`) | `ix_workflows_ws_created` (the workspace's 5k rows), then a name filter | 15.4 ms |

The name search reads all of one workspace's workflows and filters them. It's bounded by one workspace, so it needs no trigram index at these sizes; revisit if a workspace ever holds far more than 5k workflows.
