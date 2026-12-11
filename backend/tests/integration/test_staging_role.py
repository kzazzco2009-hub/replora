"""P18.4: `scripts/staging/db_role.py` makes the backend's own role and hands it the tables.

The password reaches the server only as a SCRAM verifier. CI's Postgres checks passwords on
TCP (scram-sha-256), so a login with the right and the wrong password shows the verifier works.
"""

import importlib.util
import uuid

import pytest
from alembic import command
from sqlalchemy import make_url, text
from sqlalchemy.exc import OperationalError
from test_migrations import alembic

from app.config import REPO_ROOT
from app.db.engine import make_engine

SPEC = importlib.util.spec_from_file_location(
    "db_role", REPO_ROOT / "backend" / "scripts" / "staging" / "db_role.py"
)
db_role = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(db_role)


@pytest.fixture
def url(db_url) -> str:
    if not db_url.startswith("postgresql"):
        pytest.skip("roles are Postgres only (CI's Postgres job)")
    return db_url


@pytest.fixture
def role(url):
    name = f"app_{uuid.uuid4().hex[:8]}"
    yield name
    with make_engine(url).begin() as connection:
        connection.execute(text(f"REASSIGN OWNED BY {name} TO CURRENT_USER"))
        connection.execute(text(f"DROP OWNED BY {name}"))
        connection.execute(text(f"DROP ROLE {name}"))


def login(url: str, role: str, password: str) -> str:
    as_role = make_url(url).set(username=role, password=password)
    with make_engine(as_role.render_as_string(hide_password=False)).connect() as connection:
        return connection.scalar(text("SELECT current_user"))


def test_the_verifier_has_postgres_scram_form():
    verifier = db_role.scram_verifier("pencil")

    kind, rest = verifier.split("$", 1)
    assert kind == "SCRAM-SHA-256"
    assert rest.startswith("4096:")
    assert "pencil" not in verifier


def test_the_role_logs_in_with_its_password_only(url, role):
    with make_engine(url).begin() as connection:
        db_role.make_role(connection, role, "right-password-123")

    assert login(url, role, "right-password-123") == role
    with pytest.raises(OperationalError):
        login(url, role, "wrong-password-123")


def test_the_role_owns_every_table_and_can_migrate(url, role):
    command.upgrade(alembic(url), "0014")
    with make_engine(url).begin() as connection:
        db_role.make_role(connection, role, "right-password-123")
        db_role.hand_over_tables(connection, role)
        owners = set(connection.scalars(text(
            "SELECT tableowner FROM pg_tables WHERE schemaname = 'public'"
        )))  # fmt: skip

    assert owners == {role}
    as_role = make_url(url).set(username=role, password="right-password-123")
    command.upgrade(alembic(as_role.render_as_string(hide_password=False)), "head")


def test_running_it_twice_changes_nothing(url, role):
    with make_engine(url).begin() as connection:
        db_role.make_role(connection, role, "right-password-123")
        db_role.make_role(connection, role, "right-password-123")

    assert login(url, role, "right-password-123") == role
