"""workflow save key

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-06 02:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("workflows", schema=None) as batch_op:
        batch_op.add_column(sa.Column("idempotency_key", sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column("draft_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_workflows_draft_id", "drafts", ["draft_id"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_index(
            "uq_workflows_ws_idem", ["workspace_id", "idempotency_key"], unique=True
        )
        batch_op.create_index("ix_workflows_draft_id", ["draft_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("workflows", schema=None) as batch_op:
        batch_op.drop_index("ix_workflows_draft_id")
        batch_op.drop_index("uq_workflows_ws_idem")
        batch_op.drop_constraint("fk_workflows_draft_id", type_="foreignkey")
        batch_op.drop_column("draft_id")
        batch_op.drop_column("idempotency_key")
