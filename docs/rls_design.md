# Row-level security and the database role (P18.4, S‑40, T18.2)

Status: **draft**, waiting for the Phase 18 gate. Owner: backend.

## The risk

Supabase serves every table in `public` through its Data API (PostgREST). The API connects as `anon` (with the public anon key) or `authenticated`, and Supabase grants those roles every new table in `public` by default. Replora never uses the Data API: the browser talks only to FastAPI. Any grant those roles hold is an exposure with no purpose (`plan.md` §4, row 7).

## What the migration does (`0015_rls_everywhere`)

1. **RLS on every table** (`ENABLE ROW LEVEL SECURITY`), with **no policy** for anyone. A role that RLS applies to sees no rows and can change none.
2. **The API roles lose their grants:** on every table and sequence in `public`, and through the default privileges for tables this role creates later. This step runs only where `anon` or `authenticated` exist (Supabase), so local SQLite and CI Postgres run the same migration.
3. **Not `FORCE`:** RLS doesn't restrict a table's owner, and the backend connects as the owner (below). With `FORCE`, the backend would need policies of its own, which would be a second access-control layer to keep in step with the workspace scoping in code.
4. **New tables:** a later migration that creates a table must enable RLS on it. `test_rls.py::test_every_table_has_row_level_security` fails in CI's Postgres job until it does (the `security.md` new-table check).
5. Downgrade turns RLS off and does **not** give the grants back.

## The dedicated role (Supabase, once per project)

The backend doesn't use `postgres` or the service-role key. It uses its own login role, which owns the schema objects because it runs the migrations:

```sql
-- In the Supabase SQL editor, as postgres. The password comes from the password manager.
CREATE ROLE replora_app LOGIN PASSWORD '…';
GRANT USAGE, CREATE ON SCHEMA public TO replora_app;
GRANT replora_app TO postgres;  -- lets postgres manage the objects replora_app owns
```

Then `DATABASE_URL` (Vercel, production and preview) uses `replora_app` through the pooler. The pooler user name is `replora_app.<project-ref>`. Then `alembic upgrade head` runs as that role.

## The Data API (Supabase dashboard)

Project Settings → Data API: remove `public` from **Exposed schemas**, or turn the Data API off. Replora needs neither.

## Verification

- **CI and local (done in this PR):** `tests/integration/test_rls.py` on Postgres 17 checks four things:
  - every table at `head` has RLS;
  - `anon` and `authenticated` get `permission denied`;
  - a grant given back later still shows no rows;
  - the owner still reads its rows.
- **T18.2 (on the Supabase project, at P18):** with the anon key, `GET https://<ref>.supabase.co/rest/v1/<table>` returns an error or no rows for every table. Run it for each table after the steps above, and record the result in the session log.
