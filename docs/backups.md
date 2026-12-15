# Database backups and the restore drill (D12, NFR‑10, P18.6, T18.7)

Status: rehearsed on local Postgres 17 (2026-12-11); staging backups since 2026-12-13; **staging drill passed 2026-12-14 (T18.7), recovery in 59 min**. Owner: backend (Developer A).

Supabase stays on the Free plan, which has no project backups (D12). We keep our own logical backups of the `public` schema. Storage objects are not backed up (D12).

## Tools (no install)

- `pg_dump` and `pg_restore` 17 from the `postgres:17` Docker image (Docker Desktop must be running). They match the server's major version.
- 7‑Zip (`C:\Program Files\7-Zip\7z.exe`) for AES‑256 encryption, with encrypted file names (`-mhe=on`).
- The backup key lives in the password manager ("Replora backup key"), never next to the backups.

## When

Before **every** migration, and at least **weekly**. Keep the **last four** (D12), outside Supabase and outside the repo (for example `D:\Backups\replora\`). A backup is named `<env>-<yyyy-mm-dd>-<alembic revision>.7z`.

## Take a backup (PowerShell)

The password is passed to Docker through the environment (`-e PGPASSWORD`, no value), so it appears in no command line and no history.

```powershell
$env:PGPASSWORD = Read-Host "postgres password"
$name = "staging-$(Get-Date -Format yyyy-MM-dd)-<revision>"
docker run --rm -e PGPASSWORD -v D:\Backups\replora:/out postgres:17 pg_dump `
  "host=aws-0-eu-central-1.pooler.supabase.com port=5432 user=postgres.<project-ref> dbname=postgres sslmode=require" `
  --schema=public --no-owner --format=custom --file=/out/$name.dump
Remove-Item Env:PGPASSWORD
& "C:\Program Files\7-Zip\7z.exe" a -t7z -mhe=on -p D:\Backups\replora\$name.7z D:\Backups\replora\$name.dump
Remove-Item D:\Backups\replora\$name.dump
```

7‑Zip asks for the backup key twice. Use the session pooler (5432), because `pg_dump` needs a session.

- `--schema=public` covers our tables, RLS, the `backend` policies and the grants to `replora_app`.
- `--no-owner` lets the restore make the restoring role the owner; `db_role.py` then hands the tables to `replora_owner`.

## Restore (the drill, T18.7)

Target: a **new, empty** database. There is one Supabase project (decision P18.1), so the drill uses `replora_drill` in it, like `replora_test`; after a real loss of the project, create a new one first (Frankfurt, Data API off, `docs/rls_design.md`). Time it from the decrypt to the last check. NFR‑10 sets the RTO at 4 h or less.

1. Decrypt: `& "C:\Program Files\7-Zip\7z.exe" x D:\Backups\replora\<name>.7z -oD:\Backups\replora\restore`.
2. Make the roles before the restore, because the tables' policies and grants name `replora_app`. Roles belong to the whole project, so in the same project they already exist; in a new project, run `db_role.py` as `postgres` first.
3. Create the target (`CREATE DATABASE replora_drill` as `postgres`), then restore as `postgres`. Skip two kinds of entries: the dump's `CREATE SCHEMA public` (a new database already has one) and Supabase's default privileges for its internal `supabase_admin` user (`postgres` may not change them, and they grant `anon`/`authenticated`, which we don't want). The default privileges of `postgres` and `replora_owner` (migration `0016`: new tables give `replora_app` its row rights) are kept.

   ```powershell
   $h = "host=aws-0-eu-central-1.pooler.supabase.com port=5432 user=postgres.<project-ref> sslmode=require"
   $env:PGPASSWORD = Read-Host "postgres password"
   $cmd = "pg_restore --list /in/$name.dump | grep -v -e ' SCHEMA - public ' -e 'DEFAULT ACL.*supabase_admin' > /tmp/toc && grep -c 'DEFAULT ACL' /tmp/toc && pg_restore --use-list=/tmp/toc --no-owner --exit-on-error --dbname='$h dbname=replora_drill' /in/$name.dump && echo RESTORE_OK"
   docker run --rm -e PGPASSWORD -v D:\Backups\replora\restore:/in postgres:17 sh -c $cmd
   ```

   Expect `4` (default-privilege entries kept) and `RESTORE_OK`.
4. Hand over: run `db_role.py` as `postgres` on the restored database. It also sets the two roles' passwords, and in the same project those are staging's live ones, so **log in as each role with the values first** (`psql … -c "SELECT current_user"`) and run it only if both work. Expect `RESULT owners: {'replora_owner': 22}` (the number of tables at that revision). Compare row counts of a few tables with the source.
5. Check, as `replora_owner`:
   - `alembic current` is the backup's revision, and `alembic check` reports no changes;
   - `rls_check.py` reports `none` for every problem.
6. Run the API against it, with `DATABASE_URL` set to `replora_app` on the restored database (6543) and a local `WORKER_SECRET`, in two windows: `uv run uvicorn app.main:create_app --factory --port 8000` and `uv run python -m app.worker` (not `app.dev`: it runs `alembic upgrade` first, and `replora_app` may not read `alembic_version`). Then `scripts/spike/run_checks.py http://127.0.0.1:8000 --chain-only`.
7. Delete the decrypted dump and drop `replora_drill`. If the drop says the database is in use, wait for the pooler to close its idle connections (`pg_stat_activity` shows them) or use `DROP DATABASE … WITH (FORCE)`.

**Rehearsal (local Postgres 17, 2026-12-11):**
- Setup: a database at `0016` with three users, dumped as above and encrypted.
- Restore: into an empty database, with steps 2–4, in 5 s.
- Result: `alembic current` gave `0016 (head)`, and `alembic check` reported no changes. All 22 tables passed every `rls_check` problem (`none`). `replora_app` read and updated the 3 restored users.
- Fault found: without the `--use-list` step, the restore stops at `schema "public" already exists`.

**Staging drill (T18.7, 2026-12-14, Developer A):**
- Backup: `staging-2026-12-14-0016`, `pg_dump` exit 0, 114,022 bytes; encrypted 45,922 bytes, `7z t` "Everything is Ok". Source counts: users 10, workspaces 10, files 26, runs 10, run_nodes 60, audit_events 67.
- Restore into `replora_drill` (same project): `RESTORE_OK`; both role logins proven, then `owners: {'replora_owner': 22}`; the same six counts; `alembic current` `0016 (head)`, `alembic check` no changes; `rls_check.py` as `replora_owner`: `without_rls`, `other_owner`, `api_grants`, `app_missing`, `app_extra` all `none`.
- API (local, on `replora_drill` through 6543): login 200 in 1.08 s; the 6-node run `SUCCEEDED` (185.5 s from a PC far from Frankfurt; 11–15 s on Vercel).
- **Recovery time: 59 min 14 s** (decrypt 22:52:04 to the passing run 23:51:18), within the 4 h RTO. Then `DROP DATABASE replora_drill`.
- Faults found and fixed above: (1) the restore stopped at `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` (permission denied), now skipped; (2) `app.dev` failed as `replora_app` on `alembic_version` (correct, S‑44), now the API and the worker start directly; (3) `run_checks.py` couldn't upload to local storage (a relative URL), fixed in its own PR. Also: the password-manager entry for `postgres` held another secret, so the `postgres` password was reset (letters and digits, 18 characters).

## Free-plan note

Replora uses one Free project: staging, promoted to production (decision P18.1). The drill and the test suite use their own databases in it (`replora_drill`, `replora_test`), dropped before go-live.
