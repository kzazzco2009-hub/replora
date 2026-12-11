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


def test_the_backend_role_still_reads_its_tables(url):
    """The backend connects as the tables' owner, which RLS without FORCE doesn't restrict."""
    command.upgrade(alembic(url), "head")
    with make_engine(url).begin() as connection:
        connection.execute(INSERT, {"id": "0" * 32, "email": "a@example.com"})
        connection.execute(text("CREATE ROLE rls_owner_check NOLOGIN"))
        connection.execute(text("GRANT USAGE ON SCHEMA public TO rls_owner_check"))
        connection.execute(text("ALTER TABLE users OWNER TO rls_owner_check"))
    try:
        assert len(read_as(url, "rls_owner_check", "users")) == 1
    finally:
        with make_engine(url).begin() as connection:
            connection.execute(text("DROP OWNED BY rls_owner_check CASCADE"))
            connection.execute(text("DROP ROLE rls_owner_check"))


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


def test_the_staging_check_passes_at_head(url):
    command.upgrade(alembic(url), "head")
    with make_engine(url).connect() as connection:
        found = staging_check().db_findings(connection, owner(connection))

    assert (found["without_rls"], found["other_owner"], found["api_grants"]) == ([], [], [])


def owner(connection) -> str:
    return connection.scalar(text("SELECT current_user"))
