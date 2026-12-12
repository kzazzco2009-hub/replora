"""the backend's role gets DML only (S-44)

The migrations run as the tables' owner (`replora_owner` on Supabase, `docs/rls_design.md`).
The backend connects as `replora_app`, which may read and write rows and nothing else. RLS
(0015) applies to it because it isn't the owner, so every table gets a `backend` policy that
lets it use every row. `anon` and `authenticated` still have no policy and see nothing. Tables
made later get the grant by default; their migration adds the policy (`test_rls.py` fails until
it does). `alembic_version` is the owner's only. Postgres only.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-11 22:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP = "replora_app"
DML = "SELECT, INSERT, UPDATE, DELETE"
TABLES = sa.text(
    "SELECT relname FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace "
    "AND relname <> 'alembic_version'"
)


def _postgres() -> bool:
    return op.get_bind().dialect.name == "postgresql"


def upgrade() -> None:
    if not _postgres():
        return
    bind = op.get_bind()
    if bind.scalar(sa.text("SELECT 1 FROM pg_roles WHERE rolname = :r"), {"r": APP}) is None:
        op.execute(f"CREATE ROLE {APP} NOLOGIN")  # given a login by scripts/staging/db_role.py
    op.execute(f"GRANT USAGE ON SCHEMA public TO {APP}")
    for table in bind.scalars(TABLES).all():
        op.execute(f'GRANT {DML} ON public."{table}" TO {APP}')
        op.execute(f'CREATE POLICY backend ON public."{table}" TO {APP} USING (true) '
                   "WITH CHECK (true)")  # fmt: skip
    op.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT {DML} ON TABLES TO {APP}")


def downgrade() -> None:
    if not _postgres():
        return
    op.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE {DML} ON TABLES FROM {APP}")
    for table in op.get_bind().scalars(TABLES).all():
        op.execute(f'DROP POLICY backend ON public."{table}"')
        op.execute(f'REVOKE {DML} ON public."{table}" FROM {APP}')
