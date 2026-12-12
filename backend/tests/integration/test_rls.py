"""P18.4, S-40: row-level security on every table, and nothing for Supabase's API roles.

Supabase's Data API (PostgREST) connects as `anon` or `authenticated`, and Supabase grants
those roles every new table in `public` by default. The roles are made here as Supabase makes
them, with those default grants, so the tests show what the API could read. Postgres only.
"""

import importlib.util

import pytest
from alembic import command
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError
from test_migrations import INSERT, alembic

from app.config import REPO_ROOT
from app.db.engine import make_engine

API_ROLES = ("anon", "authenticated")
APP = "replora_app"


@pytest.fixture
def url(db_url) -> str:
    if not db_url.startswith("postgresql"):
        pytest.skip("RLS is Postgres only (CI's Postgres job)")
    with make_engine(db_url).begin() as connection:
        for role in API_ROLES:
            exists = connection.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = :r"),
                                       {"r": role})  # fmt: skip
            if not exists:
                connection.execute(text(f"CREATE ROLE {role} NOLOGIN"))
            connection.execute(text(f"GRANT USAGE ON SCHEMA public TO {role}"))
            connection.execute(text(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public "
                                    f"GRANT ALL ON TABLES TO {role}"))  # fmt: skip
        if not connection.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": APP}):
            connection.execute(text(f"CREATE ROLE {APP} NOLOGIN"))
    return db_url


def tables_without_rls(url: str) -> list[str]:
    with make_engine(url).connect() as connection:
        return list(connection.scalars(text(
            "SELECT relname FROM pg_class WHERE relkind = 'r' "
            "AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity ORDER BY relname"
        )))  # fmt: skip


def read_as(url: str, role: str, table: str) -> list:
    with make_engine(url).begin() as connection:
        connection.execute(text(f"SET LOCAL ROLE {role}"))
        return connection.execute(text(f"SELECT * FROM {table}")).all()  # noqa: S608 (test names)


def test_every_table_has_row_level_security(url):
    """A new table fails this until its migration enables RLS (security.md, new-table check)."""
    command.upgrade(alembic(url), "head")

    assert tables_without_rls(url) == []


@pytest.mark.parametrize("role", API_ROLES)
def test_the_api_roles_have_no_grant_on_any_table(url, role):
    command.upgrade(alembic(url), "head")
    with make_engine(url).begin() as connection:
        connection.execute(INSERT, {"id": "0" * 32, "email": "a@example.com"})

    with pytest.raises(ProgrammingError, match="permission denied"):
        read_as(url, role, "users")


@pytest.mark.parametrize("role", API_ROLES)
def test_a_grant_given_later_still_shows_no_rows(url, role):
    """No policy exists for the API roles, so RLS hides every row even if a grant comes back."""
    command.upgrade(alembic(url), "head")
    with make_engine(url).begin() as connection:
        connection.execute(INSERT, {"id": "0" * 32, "email": "a@example.com"})
        connection.execute(text(f"GRANT SELECT ON users TO {role}"))

    assert read_as(url, role, "users") == []


def as_app(url: str, *statements: str) -> list:
    """Run `statements` as the backend's DML-only role; the last one's rows."""
    with make_engine(url).begin() as connection:
        connection.execute(text(f"SET LOCAL ROLE {APP}"))
        for statement in statements:
            result = connection.execute(text(statement))
        return result.all() if result.returns_rows else []


def test_the_app_role_reads_and_writes_the_tables(url):
    """S-44: the backend isn't the owner; its policy lets it use every row."""
    command.upgrade(alembic(url), "head")
    with make_engine(url).begin() as connection:
        connection.execute(text(f"SET LOCAL ROLE {APP}"))
        connection.execute(INSERT, {"id": "0" * 32, "email": "a@example.com"})

    rows = as_app(url, "UPDATE users SET locale = 'ar'", "SELECT locale FROM users")
    assert rows == [("ar",)]
    assert as_app(url, "DELETE FROM users", "SELECT count(*) FROM users") == [(0,)]


def test_the_app_role_claims_jobs_with_a_row_lock(url):
    """`app/db/jobs.py` claims with FOR UPDATE SKIP LOCKED, which RLS checks as an update."""
    command.upgrade(alembic(url), "head")

    assert as_app(url, "SELECT id FROM jobs FOR UPDATE SKIP LOCKED") == []


@pytest.mark.parametrize("statement", [
    "CREATE TABLE extra (id int)",
    "DROP TABLE users",
    "TRUNCATE users",
    "ALTER TABLE users ADD COLUMN extra int",
    "ALTER TABLE users DISABLE ROW LEVEL SECURITY",
    "SELECT * FROM alembic_version",
])  # fmt: skip
def test_the_app_role_cannot_change_the_schema(url, statement):
    """S-44: only DML; migrations run as the owner role."""
    command.upgrade(alembic(url), "head")

    with pytest.raises(ProgrammingError, match="permission denied|must be owner"):
        as_app(url, statement)


def test_every_table_has_the_app_policy(url):
    """A new table fails this until its migration adds the `backend` policy (security.md)."""
    command.upgrade(alembic(url), "head")
    with make_engine(url).connect() as connection:
        missing = connection.scalars(text(
            "SELECT relname FROM pg_class WHERE relkind = 'r' "
            "AND relnamespace = 'public'::regnamespace AND relname <> 'alembic_version' "
            "AND relname NOT IN (SELECT tablename FROM pg_policies WHERE :app = ANY(roles)) "
            "ORDER BY relname"
        ), {"app": APP}).all()  # fmt: skip

    assert missing == []


def staging_check():
    spec = importlib.util.spec_from_file_location(
        "rls_check", REPO_ROOT / "backend" / "scripts" / "staging" / "rls_check.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_staging_check_flags_a_schema_before_rls(url):
    command.upgrade(alembic(url), "0014")
    with make_engine(url).connect() as connection:
        found = staging_check().db_findings(connection, owner(connection))

    assert found["without_rls"] == found["tables"] != []
    assert {"anon:users", "authenticated:users"} <= set(found["api_grants"])
    assert "users" in found["app_missing"]


def test_the_staging_check_passes_at_head(url):
    command.upgrade(alembic(url), "head")
    with make_engine(url).connect() as connection:
        found = staging_check().db_findings(connection, owner(connection))

    problems = ("without_rls", "other_owner", "api_grants", "app_missing", "app_extra")
    assert {problem: found[problem] for problem in problems} == dict.fromkeys(problems, [])


def owner(connection) -> str:
    return connection.scalar(text("SELECT current_user"))
