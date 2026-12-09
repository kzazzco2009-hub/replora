"""workflow run id

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-08 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("workflows", schema=None) as batch_op:
        batch_op.add_column(sa.Column("run_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_workflows_run_id", "runs", ["run_id"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_index("ix_workflows_run_id", ["run_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("workflows", schema=None) as batch_op:
        batch_op.drop_index("ix_workflows_run_id")
        batch_op.drop_constraint("fk_workflows_run_id", type_="foreignkey")
        batch_op.drop_column("run_id")
