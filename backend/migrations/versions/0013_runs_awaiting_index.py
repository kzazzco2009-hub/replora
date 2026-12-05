"""runs awaiting approval index

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-06 04:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AWAITING = sa.text("state = 'AWAITING_APPROVAL'")


def upgrade() -> None:
    op.create_index("ix_runs_awaiting_since", "runs", ["state_since"],
                    postgresql_where=AWAITING, sqlite_where=AWAITING)  # fmt: skip


def downgrade() -> None:
    op.drop_index("ix_runs_awaiting_since", table_name="runs")
