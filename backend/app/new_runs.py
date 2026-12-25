"""Storing a new run and handing it to the worker, for the API and for schedules."""

from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from app.auth import audit
from app.core.engine.run import Run
from app.core.validation import Issue
from app.db import models as m
from app.db.engine_state import apply
from app.db.jobs import enqueue
from app.db.run_events import emit


def add_run(session: Session, ws_id: UUID, run: Run, issues: list[Issue], key: str,
            actor_id: UUID, at: datetime, detail: str | None = None,
            **source) -> m.Run:  # fmt: skip
    """The run's row, with its first event and audit entry. `source` names where it came from."""
    row = m.Run(id=run.id, workspace_id=ws_id, plan_hash=run.plan_hash, idempotency_key=key,
                created_at=at, issues=[i.model_dump(mode="json") for i in issues],
                **source)  # fmt: skip
    apply(row, run)
    session.add(row)
    session.flush()
    emit(session, row.id, "state_changed", at, state=row.state)
    audit.record(session, "run.created", actor_id, workspace_id=ws_id, target_type="run",
                 target_id=str(row.id), detail=detail)  # fmt: skip
    return row


def hand_over(session: Session, row: m.Run, at: datetime) -> None:
    """Record the new state and give the run to the worker."""
    emit(session, row.id, "state_changed", at, state=row.state)
    enqueue(session, "run_step", {"workspace_id": str(row.workspace_id), "run_id": str(row.id)},
            at)  # fmt: skip
