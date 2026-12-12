# Row-level security and the database roles (P18.4, S‑40, S‑44, T18.2)

Status: RLS **applied on staging** (2026-12-11; P18.4, T18.2). The two-role split (S‑44, `0016`) is in review; staging gets it with the steps below. Production gets the same steps at Phase 19. Owner: backend.

## The risk

Supabase serves every table in `public` through its Data API (PostgREST). The API connects as `anon` (with the public anon key) or `authenticated`, and Supabase grants those roles every new table in `public` by default. Replora never uses the Data API: the browser talks only to FastAPI. Any grant those roles hold is an exposure with no purpose (`plan.md` §4, row 7).

## What the migration does (`0015_rls_everywhere`)

1. **RLS on every table** (`ENABLE ROW LEVEL SECURITY`), with **no policy** for anyone. A role that RLS applies to sees no rows and can change none.
2. **The API roles lose their grants:** on every table and sequence in `public`, and through the default privileges for tables this role creates later. This step runs only where `anon` or `authenticated` exist (Supabase), so local SQLite and CI Postgres run the same migration.
3. **Not `FORCE`:** RLS doesn't restrict a table's owner, which runs the migrations. The backend is not the owner (S‑44, `0016` below).
4. **New tables:** a later migration that creates a table must enable RLS on it. `test_rls.py::test_every_table_has_row_level_security` fails in CI's Postgres job until it does (the `security.md` new-table check).
5. Downgrade turns RLS off and does **not** give the grants back.

## The backend's role gets DML only (`0016_app_role_dml_only`, S‑44)

1. **`replora_app`** (the backend's login) gets `SELECT, INSERT, UPDATE, DELETE` on every table, and nothing else: no `CREATE` on the schema, no `TRUNCATE`, `REFERENCES` or `TRIGGER`, no access to `alembic_version`. It can't change the schema or turn RLS off.
2. **A `backend` policy** on every table, `TO replora_app USING (true) WITH CHECK (true)`: RLS applies to the backend because it isn't the owner, and this lets it use every row. Workspace scoping stays in code, as before. `anon` and `authenticated` still have no policy.
3. **Later tables** get the DML grant through the owner's default privileges. Their migration adds the `backend` policy: `test_rls.py::test_every_table_has_the_app_policy` fails until it does.
4. Where `replora_app` doesn't exist yet (CI, a fresh database), the migration creates it without a login. Local SQLite skips the migration.

## The two roles (Supabase, once per project)

The backend doesn't use `postgres` or the service-role key. `backend/scripts/staging/db_role.py` sets up two login roles. Run it as `postgres` over the session pooler (5432):

- **`replora_owner`** owns every table in `public`, may create there, and runs the migrations (session pooler, 5432). It is used only from a developer's machine, never by Vercel.
- **`replora_app`** may only use the schema (`USAGE`; `CREATE` revoked). `0016` gives it DML and its policies. It is the user in Vercel's `DATABASE_URL` (`replora_app.<project-ref>`, transaction pooler 6543).

For both, the script creates the role or gives it a new password. The password reaches the server only as a SCRAM-SHA-256 verifier (what psql's `\password` sends), so no statement log can keep it. It grants both roles to `postgres` (`WITH INHERIT TRUE, SET TRUE`), so the dashboard can still manage them. Then it hands `replora_owner` every table in `public`: on staging these were `replora_app`'s (P18.4), and before `0015` `postgres`'s. `ALTER TABLE … OWNER` moves the old owner's grants to the new owner, so `0015` could take the API roles' grants back.

**Staging, moving to two roles:** run `db_role.py` (a new `replora_owner` password, the same `replora_app` password), then `alembic upgrade head` as `replora_owner`, then `rls_check.py` as `replora_owner`. Vercel's `DATABASE_URL` doesn't change.

## The Data API (Supabase dashboard)

Turn the Data API off (dashboard: Data API → Overview). Replora uses neither the REST nor the GraphQL API. Unticking every exposed schema instead left PostgREST answering `503 PGRST002` (no schema to cache) on staging, so switching it off is the clean state. Also keep **Automatically expose new tables** off.

## Verification

- **CI (Postgres 17):** `tests/integration/test_rls.py` checks these things at `head`:
  - every table has RLS, and every table but `alembic_version` has the `backend` policy;
  - `anon` and `authenticated` get `permission denied`, and a grant given back later still shows no rows;
  - `replora_app` reads, writes and deletes rows, and claims jobs with `FOR UPDATE SKIP LOCKED`;
  - `replora_app` can't create, drop, alter or truncate a table, turn RLS off, or read `alembic_version`.

  It also checks that the staging check below flags a schema at `0014` and passes at `head`. `test_staging_role.py` checks that `db_role.py`'s roles log in with their passwords only, that the owner owns every table and migrates to `head`, and that `replora_app` then writes rows but can't create a table.
- **T18.2 (on the Supabase project):** `backend/scripts/staging/rls_check.py <project URL>`, as `replora_owner`, with the anon key.
  - **Database side:** every table has RLS and is owned by `replora_owner`; `anon` and `authenticated` hold no privilege; `replora_app` has DML and its policy on every table (`app_missing: none`) and nothing more (`app_extra: none`).
  - **API side:** `GET /rest/v1/<table>` with the anon key, for every table, returns an error or no rows.

  Record the `RESULT` lines in the session log.
