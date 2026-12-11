# Row-level security and the database role (P18.4, S‑40, T18.2)

Status: **applied on staging** (2026-12-11; P18.4, T18.2). Production gets the same steps at Phase 19. Owner: backend.

## The risk

Supabase serves every table in `public` through its Data API (PostgREST). The API connects as `anon` (with the public anon key) or `authenticated`, and Supabase grants those roles every new table in `public` by default. Replora never uses the Data API: the browser talks only to FastAPI. Any grant those roles hold is an exposure with no purpose (`plan.md` §4, row 7).

## What the migration does (`0015_rls_everywhere`)

1. **RLS on every table** (`ENABLE ROW LEVEL SECURITY`), with **no policy** for anyone. A role that RLS applies to sees no rows and can change none.
2. **The API roles lose their grants:** on every table and sequence in `public`, and through the default privileges for tables this role creates later. This step runs only where `anon` or `authenticated` exist (Supabase), so local SQLite and CI Postgres run the same migration.
3. **Not `FORCE`:** RLS doesn't restrict a table's owner, and the backend connects as the owner (below). With `FORCE`, the backend would need policies of its own, which would be a second access-control layer to keep in step with the workspace scoping in code.
4. **New tables:** a later migration that creates a table must enable RLS on it. `test_rls.py::test_every_table_has_row_level_security` fails in CI's Postgres job until it does (the `security.md` new-table check).
5. Downgrade turns RLS off and does **not** give the grants back.

## The dedicated role (Supabase, once per project)

The backend doesn't use `postgres` or the service-role key. It uses its own login role, `replora_app`. That role owns the tables, because it runs the migrations, so RLS without `FORCE` doesn't restrict it. `backend/scripts/staging/db_role.py` sets this up. Run it as `postgres` over the session pooler (5432). It does three things:

- creates `replora_app`, or gives it a new password. The password reaches the server only as a SCRAM-SHA-256 verifier (what psql's `\password` sends), so no statement log can keep it;
- grants it `USAGE, CREATE` on `public`, and grants the role to `postgres` (`WITH INHERIT TRUE, SET TRUE`), so the dashboard can still manage what it owns;
- hands it every table already in `public`. That matters for a project whose earlier migrations ran as `postgres`, as staging did up to `0014`. `ALTER TABLE … OWNER` moves the old owner's grants to the new owner, so `0015` can take them back.

After that, `alembic upgrade head` runs as `replora_app`: through the session pooler for migrations, and with user `replora_app.<project-ref>` in `DATABASE_URL` (Vercel, transaction pooler 6543).

## The Data API (Supabase dashboard)

Turn the Data API off (dashboard: Data API → Overview). Replora uses neither the REST nor the GraphQL API. Unticking every exposed schema instead left PostgREST answering `503 PGRST002` (no schema to cache) on staging, so switching it off is the clean state. Also keep **Automatically expose new tables** off.

## Verification

- **CI (Postgres 17):** `tests/integration/test_rls.py` checks four things:
  - every table at `head` has RLS;
  - `anon` and `authenticated` get `permission denied`;
  - a grant given back later still shows no rows;
  - the owner still reads its rows.

  It also checks that the staging check below flags a schema at `0014` and passes at `head`. `test_staging_role.py` checks that `db_role.py`'s role logs in with its password only, owns every table, and can migrate to `head`.
- **T18.2 (on the Supabase project):** `backend/scripts/staging/rls_check.py <project URL>`, as `replora_app`, with the anon key.
  - **Database side:** every table has RLS and is owned by `replora_app`, and `anon` and `authenticated` hold no privilege on any of them.
  - **API side:** `GET /rest/v1/<table>` with the anon key, for every table, returns an error or no rows.

  Record the `RESULT` lines in the session log.
