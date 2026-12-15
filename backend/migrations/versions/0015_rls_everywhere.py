"""row-level security on every table (P18.4, S-40)

Supabase's Data API reads the database as `anon` or `authenticated`, and Supabase grants
those roles every new table in `public`. Every table gets RLS with no policy, so those roles
see no rows; their grants are taken away too, now and for tables this role makes later. The
backend connects as the tables' owner, which RLS without FORCE doesn't restrict. A table added
later must enable RLS in its own migration (`test_rls.py` fails until it does). Postgres only.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-08 22:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

API_ROLES = ("anon", "authenticated")
TABLES = sa.text(
    "SELECT relname FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace"
)


def _postgres() -> bool:
    return op.get_bind().dialect.name == "postgresql"


def upgrade() -> None:
    if not _postgres():
        return
    bind = op.get_bind()
    for table in bind.scalars(TABLES).all():
        op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')
    roles = bind.scalars(sa.text("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', "
                                 "'authenticated')")).all()  # fmt: skip
    for role in roles:
        op.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {role}")
        op.execute(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {role}")
        op.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM {role}")
        op.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM {role}")


def downgrade() -> None:
    """RLS goes; the API roles' grants are not given back."""
    if not _postgres():
        return
    for table in op.get_bind().scalars(TABLES).all():
        op.execute(f'ALTER TABLE public."{table}" DISABLE ROW LEVEL SECURITY')
