"""P18.4: make the backend's own database role and hand it the tables (`docs/rls_design.md`).

Once per Supabase project, from `backend/`, as `postgres` over the session pooler (5432):

    $env:DATABASE_URL = Read-Host "postgres URL (5432)"
    $env:REPLORA_APP_PASSWORD = Read-Host "replora_app password"
    uv run python scripts/staging/db_role.py
    Remove-Item Env:DATABASE_URL, Env:REPLORA_APP_PASSWORD

`replora_app` gets a login (or a new password), may create in `public`, and owns every table
there, so it runs the migrations and RLS without FORCE doesn't restrict it. The password
reaches the server only as a SCRAM verifier, never as text a statement log could keep.
"""

import base64
import hashlib
import hmac
import os

from sqlalchemy import Connection, text

from app.db.engine import make_engine

ROLE = "replora_app"
ITERATIONS = 4096


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def scram_verifier(password: str) -> str:
    """What Postgres stores for a SCRAM-SHA-256 password (as `\\password` in psql sends it)."""
    salt = os.urandom(16)
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    stored = hashlib.sha256(hmac.digest(salted, b"Client Key", "sha256")).digest()
    server = hmac.digest(salted, b"Server Key", "sha256")
    return f"SCRAM-SHA-256${ITERATIONS}:{_b64(salt)}${_b64(stored)}:{_b64(server)}"


def make_role(connection: Connection, role: str, password: str) -> None:
    """Create the role, or give it the new password; the current user may act as it."""
    exists = connection.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": role})
    verb = "ALTER" if exists else "CREATE"
    connection.exec_driver_sql(f"{verb} ROLE {role} LOGIN PASSWORD '{scram_verifier(password)}'")
    connection.exec_driver_sql(f"GRANT USAGE, CREATE ON SCHEMA public TO {role}")
    connection.exec_driver_sql(f"GRANT {role} TO CURRENT_USER WITH INHERIT TRUE, SET TRUE")


def hand_over_tables(connection: Connection, role: str) -> None:
    """Every table in `public` (with its indexes) changes owner to `role`."""
    others = text(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tableowner <> :r"
    )
    for table in connection.scalars(others, {"r": role}).all():
        connection.exec_driver_sql(f'ALTER TABLE public."{table}" OWNER TO {role}')


def main() -> None:
    with make_engine(os.environ["DATABASE_URL"]).begin() as connection:
        user, version = connection.execute(text("SELECT current_user, version()")).one()
        make_role(connection, ROLE, os.environ["REPLORA_APP_PASSWORD"])
        hand_over_tables(connection, ROLE)
        owners = connection.execute(text(
            "SELECT tableowner, count(*) FROM pg_tables WHERE schemaname = 'public' GROUP BY 1"
        )).all()  # fmt: skip
    print(f"RESULT role: {ROLE} ready, set up by {user} on {version.split(' on ')[0]}")
    print(f"RESULT owners: {dict(owners)}")


if __name__ == "__main__":
    main()
