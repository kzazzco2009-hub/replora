"""P18.4, T18.2, S-44: check RLS and the two roles from inside the database and from
Supabase's Data API.

From `backend/`, after `db_role.py` and `alembic upgrade head` as `replora_owner`:

    $env:DATABASE_URL = Read-Host "replora_owner URL (5432)"
    $env:SUPABASE_ANON_KEY = Read-Host "anon (publishable) key"
    uv run python scripts/staging/rls_check.py https://<ref>.supabase.co
    Remove-Item Env:DATABASE_URL, Env:SUPABASE_ANON_KEY

Every `RESULT` line must say `none` or `[]` for the problems it lists.
"""

import os
import sys
import urllib.error
import urllib.request

from sqlalchemy import Connection, text

from app.db.engine import make_engine

OWNER, APP = "replora_owner", "replora_app"
DML = "SELECT,INSERT,UPDATE,DELETE"
EXTRA = "TRUNCATE,REFERENCES,TRIGGER"
API_ROLES = ("anon", "authenticated")
ANY_PRIVILEGE = "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER"


def db_findings(connection: Connection, owner: str, app: str = APP) -> dict[str, list]:
    """Tables without RLS, not owned by `owner`, that an API role holds any privilege on, and
    what `app` lacks (DML and its policy) or holds beyond DML (S-44)."""
    rows = connection.execute(text(
        "SELECT c.relname, c.relrowsecurity, pg_get_userbyid(c.relowner) FROM pg_class c "
        "WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace"
    )).all()  # fmt: skip
    granted = connection.execute(text(
        "SELECT c.relname, r.rolname FROM pg_class c, pg_roles r "
        "WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace "
        "AND r.rolname = ANY(:roles) AND has_table_privilege(r.oid, c.oid, :any)"
    ), {"roles": list(API_ROLES), "any": ANY_PRIVILEGE}).all()  # fmt: skip
    app_rows = connection.execute(text(
        "SELECT c.relname, has_table_privilege(:app, c.oid, :dml), "
        "has_table_privilege(:app, c.oid, :extra), "
        "EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' "
        "AND p.tablename = c.relname AND :app = ANY(p.roles)) "
        "FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace"
    ), {"app": app, "dml": DML, "extra": EXTRA}).all()  # fmt: skip
    may_create = connection.scalar(text("SELECT has_schema_privilege(:app, 'public', 'CREATE')"),
                                   {"app": app})  # fmt: skip
    data = [row for row in app_rows if row[0] != "alembic_version"]
    return {
        "tables": sorted(name for name, _, _ in rows),
        "app_missing": sorted(name for name, dml, _, policy in data if not (dml and policy)),
        "app_extra": sorted(
            [name for name, _, extra, _ in data if extra]
            + [name for name, dml, _, _ in app_rows if name == "alembic_version" and dml]
            + (["CREATE ON SCHEMA public"] if may_create else [])
        ),
        "without_rls": sorted(name for name, rls, _ in rows if not rls),
        "other_owner": sorted(name for name, _, who in rows if who != owner),
        "api_grants": sorted(f"{role}:{name}" for name, role in granted),
    }


def api_status(base: str, key: str, table: str) -> tuple[int, bytes]:
    """What the Data API answers the anon key for `table`."""
    headers = {"apikey": key}
    if key.startswith("eyJ"):  # a legacy JWT anon key also goes as the bearer
        headers["Authorization"] = f"Bearer {key}"
    request = urllib.request.Request(f"{base}/rest/v1/{table}?select=*&limit=1", headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def main() -> None:
    with make_engine(os.environ["DATABASE_URL"]).connect() as connection:
        user = connection.scalar(text("SELECT current_user"))
        head = connection.scalar(text("SELECT version_num FROM alembic_version"))
        found = db_findings(connection, OWNER)
    print(
        f"RESULT db: as {user} (owner should be {OWNER}), migration {head}, "
        f"{len(found['tables'])} tables"
    )
    for problem in ("without_rls", "other_owner", "api_grants", "app_missing", "app_extra"):
        print(f"RESULT {problem}: {found[problem] or 'none'}")
    base, key = sys.argv[1].rstrip("/"), os.environ["SUPABASE_ANON_KEY"]
    answers = {table: api_status(base, key, table) for table in found["tables"]}
    readable = sorted(table for table, (status, body) in answers.items()
                      if status == 200 and body.strip() != b"[]")  # fmt: skip
    codes = sorted({status for status, _ in answers.values()})
    print(f"RESULT api: statuses {codes} for {len(answers)} tables; rows readable: {readable}")
    print(f"RESULT api sample ({found['tables'][0]}): {answers[found['tables'][0]][1][:160]!r}")


if __name__ == "__main__":
    main()
