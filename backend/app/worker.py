"""The database job worker (P8.2, P8.3): `uv run python -m app.worker`.

A `run_step` job runs **one** node of its run, then enqueues the next step in the same
transaction that finishes the job. No job lasts longer than a node, which is the chain a
serverless function follows (P8.8). The engine already resumes a RUNNING run and skips the nodes
recorded in `run_nodes` (P4.6), so a step is `execute` with a ledger that stops the job right
after it records one new node.

A worker that dies mid-node leaves its job leased. When the lease ends another worker claims it
and runs the node again: nothing was recorded for it. A failed node is not recorded either, so
each later step meets it again (it fails the same way) on the way to the next node.
"""

import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.orm import Session, sessionmaker

from app.auth.mail import ConsoleMailer, mailer_of
from app.config import Settings
from app.core.artifact_type import ArtifactType
from app.core.artifacts import ArtifactLineage, ArtifactRef
from app.core.engine.executor import Done, Execution, NodeKey, OperationError, execute
from app.core.engine.run import Run, transition
from app.core.engine.store import Data
from app.core.run_issue_codes import RunIssueCode
from app.core.run_state import RunAction, RunState
from app.core.validation import Issue
from app.db import models as m
from app.db.engine import make_engine, make_sessions
from app.db.engine_state import DbArtifactStore, DbLedger, apply, load_run
from app.db.jobs import claim, enqueue, finish
from app.db.repos import get, scoped
from app.db.run_events import emit
from app.housekeeping import EVERY, housekeep
from app.observability import configure_logging
from app.ops.registry import HANDLERS, REGISTRY
from app.storage.local import LocalStorage
from app.storage.verified import read_verified

LEASE = timedelta(minutes=5)
CRASHES = 3  # a step whose worker died this many times fails its run (RUN_CRASHED)
ACTIVE = {RunState.QUEUED, RunState.RUNNING, RunState.CANCEL_REQUESTED}
logger = logging.getLogger(__name__)


class _Stepped(BaseException):
    """This job's node is done: stop here and let the next job continue the run."""


class _BadInput(Exception):
    """An input file of the run can't be read as it was recorded (S-16)."""

    def __init__(self, index: int, node_id: str, error: OperationError) -> None:
        params = {"error": error.code, "attempts": 1, **error.params}
        self.issue = Issue(code=RunIssueCode.NODE_FAILED, path=f"inputs/{index}",
                           node_id=node_id, params=params)  # fmt: skip


class _OneNode:
    """The run's ledger, which ends the job after recording one new node and its event."""

    def __init__(self, ledger: DbLedger, sessions: sessionmaker[Session], clock) -> None:
        self.ledger, self.sessions, self.clock = ledger, sessions, clock

    def __contains__(self, key: object) -> bool:
        return key in self.ledger

    def __getitem__(self, key: NodeKey) -> Done:
        return self.ledger[key]

    def __setitem__(self, key: NodeKey, done: Done) -> None:
        """The node and its event commit together, so a crash between them loses neither (T17.6)."""
        with self.sessions.begin() as session:
            self.ledger.record(session, key, done)
            emit(session, key[0], "node_finished", self.clock(), node_id=key[1],
                 warnings=[w.model_dump(mode="json") for w in done.warnings])  # fmt: skip
        raise _Stepped


def run_step(sessions: sessionmaker[Session], storage, ws_id: UUID, run_id: UUID,
             clock: Callable[[], datetime]) -> bool:  # fmt: skip
    """Advance the run by one node. True when it needs another step."""
    with sessions() as session:
        run = load_run(session, ws_id, run_id)
        file_ids = get(session, m.Run, ws_id, run_id).file_ids
    if run.state not in ACTIVE:
        return False
    if _overdue(run, clock()):
        limit = run.definition.resource_policy.run_timeout_seconds
        issue = Issue(code=RunIssueCode.RUN_TIMEOUT, path="", params={"seconds": limit})
        _fail(sessions, ws_id, run, issue, clock())
        return False
    store = DbArtifactStore(sessions, ws_id, storage, run_id=run_id)
    inputs = {}
    if run.state is not RunState.CANCEL_REQUESTED:
        try:
            inputs = _inputs(sessions, store, run, file_ids)
        except _BadInput as bad:
            _fail(sessions, ws_id, run, bad.issue, clock())
            return False
    try:
        done = execute(run, REGISTRY, HANDLERS, store, inputs,
                       ledger=_OneNode(DbLedger(sessions, ws_id, run_id), sessions, clock),
                       clock=clock, cancelled=lambda: _asked_to_cancel(sessions, ws_id, run_id),
                       checkpoint=lambda r: _save(sessions, ws_id, r))  # fmt: skip
    except _Stepped:
        return True
    _finished(sessions, ws_id, done)
    return False


def _inputs(sessions, store: DbArtifactStore, run: Run, file_ids: list[str]) -> dict:
    """The run's input artifacts by input name, made from its files on the first step only."""
    ws_id = store.workspace_id
    with sessions() as session:
        made = session.scalars(scoped(m.Artifact, ws_id).where(
            m.Artifact.run_id == run.id, m.Artifact.node_id.is_(None))).all()  # fmt: skip
        known = {row.source["file_id"]: _ref(row) for row in made}
        files = {str(f.id): f for f in session.scalars(
            scoped(m.File, ws_id).where(m.File.id.in_([UUID(i) for i in file_ids])))}  # fmt: skip
    for index, file_id in enumerate(file_ids):
        if file_id not in known:
            file = files.get(file_id)
            try:
                if file is None:  # deleted after the run was created
                    raise OperationError("FILE_INTEGRITY")
                content = read_verified(store.storage, file.storage_key, file.sha256)
            except OperationError as error:
                reader = run.definition.inputs[index].targets[0].node_id
                raise _BadInput(index, reader, error) from error
            data = Data(content, file.detected_type,
                        {"file": file.display_name, "file_id": file_id})  # fmt: skip
            known[file_id] = store.put(data, ArtifactType.RAW_FILE, ArtifactLineage())
    return {i.name: known[f] for i, f in zip(run.definition.inputs, file_ids, strict=True)}


def _ref(row: m.Artifact) -> ArtifactRef:
    return ArtifactRef(id=row.id, type=row.type, format=row.format, sha256=row.sha256,
                       workspace_id=row.workspace_id,
                       lineage=ArtifactLineage.model_validate(row.lineage))  # fmt: skip


def _asked_to_cancel(sessions, ws_id: UUID, run_id: UUID) -> bool:
    with sessions() as session:
        return get(session, m.Run, ws_id, run_id).state == RunState.CANCEL_REQUESTED


def _save(sessions, ws_id: UUID, run: Run) -> None:
    """The engine's checkpoint: the run's new state, and its event when it changed."""
    with sessions.begin() as session:
        row = get(session, m.Run, ws_id, run.id)
        changed = row.state != run.state.value
        apply(row, run)
        if changed:
            emit(session, run.id, "state_changed", run.state_since, state=row.state)


def _overdue(run: Run, now: datetime) -> bool:
    """S-13: a RUNNING run past `run_timeout_seconds` since it started. A node that outlives the
    function is claimed again after each lease; this ends that loop (T17.6)."""
    limit = timedelta(seconds=run.definition.resource_policy.run_timeout_seconds)
    return run.state is RunState.RUNNING and now - run.state_since > limit


def _fail(sessions, ws_id: UUID, run: Run, issue: Issue, at: datetime) -> None:
    """End a run that can't go on: its inputs are bad, or it ran out of time."""
    if run.state is RunState.QUEUED:
        run = transition(run, RunAction.START, at)
        _save(sessions, ws_id, run)
    failed = transition(run, RunAction.FAIL, at)
    _save(sessions, ws_id, failed)
    _finished(sessions, ws_id, Execution(failed, {}, {}, [issue]))


def _crashed(sessions, ws_id: UUID, run_id: UUID, at: datetime) -> None:
    """S-13 memory guard (T17.6): this step's worker died `CRASHES` times, for example out of
    memory, so its run fails instead of the step being claimed forever."""
    with sessions() as session:
        run = load_run(session, ws_id, run_id)
    if run.state in ACTIVE:
        issue = Issue(code=RunIssueCode.RUN_CRASHED, path="", params={"attempts": CRASHES})
        _fail(sessions, ws_id, run, issue, at)


def _finished(sessions, ws_id: UUID, done: Execution) -> None:
    """Save the run's issues, and write the one line the failed-run alert counts (P19.5)."""
    with sessions.begin() as session:
        row = get(session, m.Run, ws_id, done.run.id)
        row.issues = [issue.model_dump(mode="json") for issue in done.issues]
    run = done.run
    level = logging.WARNING if run.state in (RunState.FAILED, RunState.PARTIAL) else logging.INFO
    logger.log(level, "run finished", extra={
        "run_id": str(run.id), "workspace_id": str(ws_id), "state": run.state.value,
        "issues": [issue.code for issue in done.issues],
        "seconds": round((run.state_since - run.created_at).total_seconds(), 1)})  # fmt: skip


def work_once(sessions: sessionmaker[Session], storage, clock=lambda: datetime.now(UTC)) -> bool:
    """Claim one due job and do it. False when there was none."""
    job = claim(sessions, clock(), LEASE)
    if job is None:
        return False
    ws_id, run_id = UUID(job.payload["workspace_id"]), UUID(job.payload["run_id"])
    if job.attempts > CRASHES:
        _crashed(sessions, ws_id, run_id, clock())
        more = False
    else:
        more = run_step(sessions, storage, ws_id, run_id, clock)
    with sessions.begin() as session:
        finish(session, job.id)
        if more:
            enqueue(session, job.kind, job.payload, clock())
    return True


def main() -> None:
    configure_logging()
    settings = Settings()
    sessions = make_sessions(make_engine(settings.database_url))
    storage = LocalStorage(settings.data_dir / "storage", "worker: never signs")
    due = datetime.now(UTC)
    while True:
        due = tick(sessions, storage, settings, due)


def tick(sessions, storage, settings: Settings, due: datetime) -> datetime:
    """One pass of the worker loop; the next time housekeeping is due.

    An error (a DB restart, a storage timeout) is logged and never ends the process: the job
    stays leased and is retried after the lease (T17.6). Housekeeping moves on even when it fails,
    so a broken sweep can't stop the jobs.
    """
    at = datetime.now(UTC)
    if at >= due:
        due = at + EVERY
        _logged(lambda: logger.info("housekeeping %s", _sweep(sessions, storage, settings, at)))
    if not _logged(lambda: work_once(sessions, storage)):
        time.sleep(1)
    return due


def _sweep(sessions, storage, settings: Settings, at: datetime) -> dict[str, int]:
    return housekeep(sessions, storage, settings, mailer_of(settings) or ConsoleMailer(), at)


def _logged(action: Callable[[], object]) -> object:
    """The action's result, or False when it raised (logged with its traceback)."""
    try:
        return action()
    except Exception:
        logger.exception("worker pass failed; its job is retried after the lease")
        return False


if __name__ == "__main__":
    main()
