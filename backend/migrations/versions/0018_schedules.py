"""schedules: a saved workflow that runs by itself (operations v2, docs/ops_schedules_design.md)

A new table, so on Postgres it gets RLS and the `backend` policy here (0015, 0016). The DML grant
comes from 0016's default privileges.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-25 22:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")
AT = sa.DateTime(timezone=True)


def _fk(column: str, table: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint([column], [f"{table}.id"], ondelete=ondelete,
                                   name=op.f(f"fk_schedules_{column}"))  # fmt: skip


def upgrade() -> None:
    op.create_table(
        "schedules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", AT, nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("workflow_id", sa.Uuid(), nullable=False),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("plan_hash", sa.String(64), nullable=False),
        sa.Column("days", JSON, nullable=False),
        sa.Column("patterns", JSON, nullable=False),
        sa.Column("files_since", AT, nullable=False),
        sa.Column("next_run_at", AT, nullable=True),
        sa.Column("last_at", AT, nullable=True),
        sa.Column("last_outcome", sa.String(24), nullable=True),
        sa.Column("last_run_id", sa.Uuid(), nullable=True),
        _fk("workspace_id", "workspaces", "CASCADE"),
        _fk("workflow_id", "workflows", "CASCADE"),
        _fk("approved_by", "users", "SET NULL"),
        _fk("last_run_id", "runs", "SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_schedules")),
    )
    op.create_index("uq_schedules_workflow_id", "schedules", ["workflow_id"], unique=True)
    for column in ("workspace_id", "approved_by", "last_run_id", "next_run_at"):
        op.create_index(f"ix_schedules_{column}", "schedules", [column])
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY")
        op.execute("CREATE POLICY backend ON public.schedules TO replora_app USING (true) "
                   "WITH CHECK (true)")  # fmt: skip


def downgrade() -> None:
    op.drop_table("schedules")
