"""run_nodes.rows_in / rows_out: a step's table rows (operations v2 Step 1, #473 §10)

Nullable: steps with no table input or output, and nodes that finished before this revision,
have none. Additive, so the backend's DML grant (0016) covers them.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-15 01:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("run_nodes") as table:
        table.add_column(sa.Column("rows_in", sa.Integer(), nullable=True))
        table.add_column(sa.Column("rows_out", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("run_nodes") as table:
        table.drop_column("rows_out")
        table.drop_column("rows_in")
