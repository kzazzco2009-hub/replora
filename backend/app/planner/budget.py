"""The AI planner's daily token budget for each workspace (P12.4, S-73). Days are UTC."""

import math
from datetime import UTC, datetime, time, timedelta
from uuid import UUID

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.db import models as m
from app.db.repos import scoped

DAILY_TOKENS = 200_000


def wait(session: Session, ws_id: UUID, now: datetime) -> int | None:
    """Seconds until the workspace may use the AI again; None when it may now."""
    now = now.astimezone(UTC)
    today = scoped(m.PlannerUsage, ws_id).where(m.PlannerUsage.day == now.date())
    row = session.scalars(today).one_or_none()
    if row is None or row.tokens < DAILY_TOKENS:
        return None
    midnight = datetime.combine(now.date() + timedelta(days=1), time(), UTC)
    return math.ceil((midnight - now).total_seconds())


def spend(session: Session, ws_id: UUID, tokens: int, now: datetime) -> None:
    """Add tokens to today's count, atomically (an upsert)."""
    insert = pg_insert if session.get_bind().dialect.name == "postgresql" else sqlite_insert
    day = now.astimezone(UTC).date()
    statement = insert(m.PlannerUsage).values(workspace_id=ws_id, day=day, tokens=tokens)
    session.execute(statement.on_conflict_do_update(
        index_elements=["workspace_id", "day"], set_={"tokens": m.PlannerUsage.tokens + tokens}
    ))  # fmt: skip
