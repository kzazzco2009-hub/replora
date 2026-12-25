"""Scheduled runs (operations v2, docs/ops_schedules_design.md).

`run_due` starts every schedule whose time has come, each in its own transaction, so one that
fails never stops the others. Housekeeping calls it.
"""

import logging
import unicodedata
from collections.abc import Sequence
from datetime import datetime, time, timedelta
from enum import StrEnum
from fnmatch import fnmatchcase
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.auth import audit
from app.auth.mail import Mailer, Message, compose
from app.auth.permissions import Permission, Role, allowed
from app.core.artifact_type import ArtifactType
from app.core.engine.executor import OperationError
from app.core.engine.replay import ReplayInput, start_replay
from app.core.engine.run import approve
from app.core.run_state import RunState
from app.core.workflow import WorkflowDefinition
from app.db import models as m
from app.db.engine_state import apply
from app.db.repos import get, scoped
from app.new_runs import add_run, hand_over
from app.ops.facts import FORMATS, file_facts
from app.storage.verified import read_verified

RUN_HOUR = 3
"""UTC, the hour of the daily cron (`vercel.json`)."""
logger = logging.getLogger(__name__)


class ScheduleOutcome(StrEnum):
    STARTED = "started"
    NEEDS_REVIEW = "needs_review"
    NEEDS_APPROVAL = "needs_approval"
    NO_FILE = "no_file"
    UNREADABLE_FILE = "unreadable_file"
    STOPPED = "stopped"


SKIPPED = {ScheduleOutcome.NO_FILE, ScheduleOutcome.UNREADABLE_FILE}


def next_run(days: Sequence[int], after: datetime) -> datetime:
    """The first chosen day's run time after `after`."""
    today = datetime.combine(after.date(), time(RUN_HOUR), after.tzinfo)
    coming = (today + timedelta(days=n) for n in range(8))
    return next(at for at in coming if at > after and at.isoweekday() in days)


def matches(name: str, pattern: str) -> bool:
    """`*` and `?` only, ignoring letter case; a bracket is just a character."""
    name, pattern = (unicodedata.normalize("NFC", t).casefold() for t in (name, pattern))
    return fnmatchcase(name, pattern.replace("[", "[[]"))


def run_due(sessions: sessionmaker[Session], storage, app_url: str, mailer: Mailer,
            now: datetime) -> int:  # fmt: skip
    """Run every due schedule once. How many started a run."""
    with sessions() as session:
        ids = due_schedules(session, now)
    outcomes = [_run_one(sessions, storage, app_url, mailer, i, now) for i in ids]
    return outcomes.count(ScheduleOutcome.STARTED)


def due_schedules(session: Session, now: datetime) -> list[tuple[UUID, UUID]]:
    """The workspace and id of each due schedule, in every workspace."""
    due = select(m.Schedule).where(m.Schedule.next_run_at <= now)
    return [(row.workspace_id, row.id) for row in session.scalars(due)]


def _run_one(sessions, storage, app_url: str, mailer: Mailer, ids: tuple[UUID, UUID],
             now: datetime) -> ScheduleOutcome | None:  # fmt: skip
    try:
        with sessions.begin() as session:
            query = scoped(m.Schedule, ids[0]).where(m.Schedule.id == ids[1],
                                                     m.Schedule.next_run_at <= now)  # fmt: skip
            row = session.scalars(query.with_for_update(skip_locked=True)).one_or_none()
            if row is None:  # another sweep has it
                return None
            row.last_outcome, row.last_run_id = _start(session, storage, row, now)
            row.last_at = now
            stopped = row.last_outcome == ScheduleOutcome.STOPPED
            row.next_run_at = None if stopped else next_run(row.days, now)
            message, outcome = _message(session, row, app_url), ScheduleOutcome(row.last_outcome)
        if message:
            mailer.send(message)
        return outcome
    except Exception:
        logger.exception("schedule %s failed", ids[1])
        return None


def _start(session: Session, storage, row: m.Schedule,
           now: datetime) -> tuple[ScheduleOutcome, UUID | None]:  # fmt: skip
    """The day's run, approved when its plan is the one the schedule approved."""
    if not _may_approve(session, row):
        return ScheduleOutcome.STOPPED, None
    version = _latest(session, row)
    definition = WorkflowDefinition.model_validate(version.definition)
    files = _new_files(session, row)
    if files is None:
        return ScheduleOutcome.NO_FILE, None
    try:
        found = [_columns(storage, f) for f in files]
    except OperationError:
        return ScheduleOutcome.UNREADABLE_FILE, None
    given = {contract.name: ReplayInput(ArtifactType.RAW_FILE, columns)
             for contract, columns in zip(definition.inputs, found, strict=True)}  # fmt: skip
    run, issues = start_replay(definition, given, now)
    key = f"schedule:{row.id}:{row.next_run_at:%Y-%m-%d}"
    source = {"workflow_version_id": version.id, "definition": version.definition,
              "file_ids": [str(f.id) for f in files]}  # fmt: skip
    created = add_run(session, row.workspace_id, run, issues, key, row.approved_by, now,
                      detail="schedule", **source)  # fmt: skip
    row.files_since = max(f.created_at for f in files)
    if run.state is RunState.NEEDS_REVIEW:
        return ScheduleOutcome.NEEDS_REVIEW, created.id
    if run.plan_hash != row.plan_hash:
        return ScheduleOutcome.NEEDS_APPROVAL, created.id
    apply(created, approve(run, row.plan_hash, row.approved_by, now))
    hand_over(session, created, now)
    audit.record(session, "run.approved", row.approved_by, workspace_id=row.workspace_id,
                 target_type="run", target_id=str(created.id), detail="schedule")  # fmt: skip
    return ScheduleOutcome.STARTED, created.id


def _may_approve(session: Session, row: m.Schedule) -> bool:
    """Whether the person who approved the schedule still could."""
    role = session.scalars(
        select(m.Membership.role)
        .join(m.User, m.User.id == m.Membership.user_id)
        .where(m.Membership.workspace_id == row.workspace_id, m.User.id == row.approved_by,
               m.User.deleted_at.is_(None))
    ).one_or_none()  # fmt: skip
    return role is not None and allowed(Role(role), Permission.RUNS_APPROVE)


def _latest(session: Session, row: m.Schedule) -> m.WorkflowVersion:
    flow = get(session, m.Workflow, row.workspace_id, row.workflow_id)
    query = scoped(m.WorkflowVersion, row.workspace_id).where(
        m.WorkflowVersion.workflow_id == flow.id, m.WorkflowVersion.version == flow.latest_version
    )
    return session.scalars(query).one()


def _columns(storage, file: m.File) -> list[str]:
    content = read_verified(storage, file.storage_key, file.sha256)
    return [c.name for c in file_facts(file.display_name, file.detected_type, content).columns]


def _new_files(session: Session, row: m.Schedule) -> list[m.File] | None:
    """The newest new file for each input, none used twice; None when an input has none."""
    query = scoped(m.File, row.workspace_id).where(
        m.File.status == "ready", m.File.created_at > row.files_since,
        m.File.detected_type.in_(FORMATS))  # fmt: skip
    new = list(session.scalars(query.order_by(m.File.created_at.desc(), m.File.id.desc())))
    chosen = []
    for pattern in row.patterns:
        found = next((f for f in new if matches(f.display_name, pattern)), None)
        if found is None:
            return None
        new.remove(found)
        chosen.append(found)
    return chosen


def _message(session: Session, row: m.Schedule, app_url: str) -> Message | None:
    """The email for the approver when the day needs them or was skipped."""
    if row.last_outcome in {ScheduleOutcome.STARTED, ScheduleOutcome.STOPPED}:
        return None
    user = session.get(m.User, row.approved_by)
    if row.last_outcome in SKIPPED:
        kind, page = "schedule_skipped", f"workflows/{row.workflow_id}"
    else:
        kind, page = "schedule_waiting", f"runs/{row.last_run_id}/review"
    return compose(user.email, kind, user.locale, f"{app_url}/{user.locale}/{page}")
