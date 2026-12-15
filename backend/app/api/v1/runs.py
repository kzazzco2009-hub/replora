"""§7 runs lifecycle (docs/api_contract.md): create, approve, cancel, read and poll (P8.1, P8.4).

Approving or cancelling hands the run to the worker with a `run_step` job (P8.2). A run from a
saved workflow replays its pinned version on new files (P13.2, docs/replay_design.md).
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Query, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.models import Cursor, Limit
from app.api.problem import (
    ERROR_RESPONSES,
    NOT_FOUND_RESPONSE,
    ProblemError,
    ProblemItem,
    invalid,
)
from app.api.session import cursor_position, database, now
from app.api.v1 import run_models as api
from app.api.v1.drafts import checked
from app.api.v1.outputs import summary
from app.api.v1.run_models import (
    EVENT,
    ApproveRequest,
    ResolveRequest,
    RunEvents,
    RunFromDraft,
    RunFromWorkflow,
    RunState,
    RunSummaryPage,
)
from app.api.v1.workflows import file_columns, pinned, workflow
from app.auth import audit, limits
from app.auth.access import not_found
from app.core.artifact_type import ArtifactType
from app.core.engine.replay import ReplayInput, start_replay
from app.core.engine.run import (
    PlanHashMismatchError,
    approval_expires_at,
    approve,
    expire_if_stale,
    new_run,
    transition,
)
from app.core.engine.run import Run as EngineRun
from app.core.review import AnswerError, answer
from app.core.run_issue_codes import RunIssueCode
from app.core.run_state import InvalidTransitionError, RunAction, next_state
from app.core.validation import Issue
from app.core.workflow import WorkflowDefinition
from app.db import models as m
from app.db.engine_state import apply, load_run
from app.db.jobs import enqueue
from app.db.repos import cursor_of, get, page_query, scoped
from app.db.run_events import emit

IdempotencyKey = Annotated[
    UUID,
    Header(
        alias="Idempotency-Key",
        description="One per user action, reused on retry. A reuse with another body is 409",
    ),
]

router = APIRouter(
    prefix="/workspaces/{ws_id}/runs",
    tags=["runs"],
    responses=ERROR_RESPONSES | NOT_FOUND_RESPONSE,
)
RunBody = RunFromDraft | RunFromWorkflow
MISMATCH = ProblemError(409, "IDEMPOTENCY_KEY_MISMATCH", "The key was used for another request")


@router.post("", status_code=201, name="create")
def create_run(
    ws_id: UUID, body: RunFromDraft | RunFromWorkflow, idempotency_key: IdempotencyKey,
    request: Request,
) -> api.Run:  # fmt: skip
    """Start a run from a draft or a saved workflow. It waits in `AWAITING_APPROVAL`.

    A draft that is not valid is refused with 422 `DRAFT_INVALID`, its issues in `errors`.
    """
    if not _replayed(request, ws_id, str(idempotency_key)):
        limits.spend(request, limits.RUNS)
    try:
        with database(request).begin() as session:
            return _create(session, ws_id, body, str(idempotency_key), request)
    except IntegrityError:
        with database(request)() as session:  # the same key won a race: answer with its run
            return _created(session, ws_id, body, str(idempotency_key), request)


def _replayed(request: Request, ws_id: UUID, key: str) -> bool:
    """A retry with a key already used: it creates nothing, so it costs no rate-limit budget."""
    with database(request)() as session:
        query = scoped(m.Run, ws_id).where(m.Run.idempotency_key == key)
        return session.scalars(query).first() is not None


def _created(session: Session, ws_id: UUID, body: RunBody, key: str, request: Request):
    row = session.scalars(scoped(m.Run, ws_id).where(m.Run.idempotency_key == key)).one()
    if not _same(session, ws_id, row, body):
        raise MISMATCH
    return to_run(session, ws_id, row, request)


def _same(session: Session, ws_id: UUID, row: m.Run, body: RunBody) -> bool:
    """Whether the run made with this key came from the same request body."""
    if isinstance(body, RunFromDraft):
        return row.draft_id == body.draft_id
    if row.workflow_version_id is None:
        return False
    version = get(session, m.WorkflowVersion, ws_id, row.workflow_version_id)
    return ((version.workflow_id, version.version) == (body.workflow_id, body.version)
            and row.file_ids == [str(i) for i in body.file_ids])  # fmt: skip


def _from_draft(session: Session, ws_id: UUID, body: RunFromDraft, at: datetime):
    """A valid draft's run, waiting for approval, and the row fields that name its source."""
    draft = get(session, m.Draft, ws_id, body.draft_id)
    if draft is None:
        raise not_found()
    drafted, report = checked(session, ws_id, draft)
    if not report.valid:
        items = [ProblemItem(path=i.path, code=i.code, params=i.params) for i in report.errors]
        raise ProblemError(422, "DRAFT_INVALID", "The draft is not valid", errors=items)
    run = new_run(drafted.definition, at)
    run = transition(transition(run, RunAction.VALIDATE, at), RunAction.REQUEST_APPROVAL, at)
    return run, [], {"draft_id": draft.id, "file_ids": draft.file_ids,
                     "definition": run.definition.model_dump(mode="json")}  # fmt: skip


def _from_workflow(session: Session, ws_id: UUID, body: RunFromWorkflow, request: Request,
                   at: datetime):  # fmt: skip
    """A replay of the pinned version on new files: NEEDS_REVIEW if their columns drifted."""
    version = pinned(session, ws_id, workflow(session, ws_id, body.workflow_id), body.version)
    definition = WorkflowDefinition.model_validate(version.definition)
    found = file_columns(session, request, ws_id, body.file_ids, len(definition.inputs))
    given = {contract.name: ReplayInput(type=ArtifactType.RAW_FILE, columns=columns)
             for contract, columns in zip(definition.inputs, found, strict=True)}  # fmt: skip
    run, issues = start_replay(definition, given, at)
    return run, issues, {"workflow_version_id": version.id, "definition": version.definition,
                         "file_ids": [str(i) for i in body.file_ids]}  # fmt: skip


def _create(session: Session, ws_id: UUID, body: RunBody, key: str, request: Request):
    if session.scalars(scoped(m.Run, ws_id).where(m.Run.idempotency_key == key)).first():
        return _created(session, ws_id, body, key, request)
    at, user = now(request), request.state.caller.user
    if isinstance(body, RunFromDraft):
        run, issues, source = _from_draft(session, ws_id, body, at)
    else:
        run, issues, source = _from_workflow(session, ws_id, body, request, at)
    row = m.Run(id=run.id, workspace_id=ws_id, plan_hash=run.plan_hash, idempotency_key=key,
                created_at=at, issues=[i.model_dump(mode="json") for i in issues],
                **source)  # fmt: skip
    apply(row, run)
    session.add(row)
    session.flush()
    emit(session, row.id, "state_changed", at, state=row.state)
    audit.record(session, "run.created", user.id, workspace_id=ws_id, target_type="run",
                 target_id=str(row.id))  # fmt: skip
    return to_run(session, ws_id, row, request)


@router.post("/{run_id}/approve", status_code=202, name="approve")
def approve_run(
    ws_id: UUID, run_id: UUID, body: ApproveRequest, idempotency_key: IdempotencyKey,
    request: Request,
) -> api.Run:  # fmt: skip
    """Approve the exact plan shown: 409 `PLAN_HASH_MISMATCH` if it changed.

    Only from `AWAITING_APPROVAL`; otherwise 409 `INVALID_STATE_TRANSITION`.
    """
    at, user, key = now(request), request.state.caller.user, str(idempotency_key)
    with database(request).begin() as session:
        row = _run(session, ws_id, run_id)
        if row.approve_key == key:
            if body.plan_hash != row.plan_hash:
                raise MISMATCH
            return to_run(session, ws_id, row, request)
        run = expire_if_stale(load_run(session, ws_id, run_id), at, _ttl(request))
        run = _move(lambda: approve(run, body.plan_hash, user.id, at))
        apply(row, run)
        row.approve_key = key
        _hand_over(session, row, at)
        audit.record(session, "run.approved", user.id, workspace_id=ws_id, target_type="run",
                     target_id=str(row.id))  # fmt: skip
        return to_run(session, ws_id, row, request)


@router.post("/{run_id}/resolve", name="resolve")
def resolve_run(
    ws_id: UUID, run_id: UUID, body: ResolveRequest, idempotency_key: IdempotencyKey,
    request: Request,
) -> api.Run:  # fmt: skip
    """Answer the review questions: a new `plan_hash`, waiting again in `AWAITING_APPROVAL`.

    Only from `NEEDS_REVIEW`; otherwise 409 `INVALID_STATE_TRANSITION`.
    409 `PLAN_HASH_MISMATCH` if the plan changed since it was reviewed.
    Every question (an issue with `params.options`) needs one of its options. The run's recorded
    nodes are dropped, so the approved run computes everything again with the answers.
    """
    at, key = now(request), str(idempotency_key)
    with database(request).begin() as session:
        row = _run(session, ws_id, run_id)
        if row.resolve_key == key:
            return to_run(session, ws_id, row, request)
        run = load_run(session, ws_id, run_id)
        if run.state is RunState.NEEDS_REVIEW and body.plan_hash != row.plan_hash:
            raise ProblemError(409, "PLAN_HASH_MISMATCH", "The plan changed; review it")
        _move(lambda: next_state(run.state, RunAction.RESOLVE))
        issues = [Issue.model_validate(issue) for issue in row.issues]
        choices = [(c.code, c.path, c.value) for c in body.choices]
        try:
            definition = answer(run.definition, issues, choices)
        except AnswerError as error:
            path = "body.choices" if error.index is None else f"body.choices.{error.index}"
            raise invalid(path, error.code) from error
        run = transition(run.model_copy(update={"definition": definition, "approval": None}),
                         RunAction.RESOLVE, at)  # fmt: skip
        for node in session.scalars(scoped(m.RunNode, ws_id).where(m.RunNode.run_id == run_id)):
            session.delete(node)
        row.definition, row.plan_hash = definition.model_dump(mode="json"), run.plan_hash
        row.approved_by = row.approved_at = row.approve_key = None
        row.issues, row.resolve_key = [], key
        apply(row, run)
        emit(session, row.id, "state_changed", at, state=row.state)
        session.flush()
        return to_run(session, ws_id, row, request)


@router.post("/{run_id}/cancel", status_code=202, name="cancel")
def cancel_run(ws_id: UUID, run_id: UUID, request: Request) -> api.Run:
    """Ask to stop (`AWAITING_APPROVAL`, `QUEUED`, `RUNNING`); `NEEDS_REVIEW` stops at once."""
    at, user = now(request), request.state.caller.user
    with database(request).begin() as session:
        row = _run(session, ws_id, run_id)
        run = load_run(session, ws_id, run_id)
        run = _move(lambda: transition(run, RunAction.CANCEL, at))
        apply(row, run)
        if run.state is RunState.CANCEL_REQUESTED:
            _hand_over(session, row, at)
        else:
            emit(session, row.id, "state_changed", at, state=row.state)
        audit.record(session, "run.cancelled", user.id, workspace_id=ws_id, target_type="run",
                     target_id=str(row.id))  # fmt: skip
        return to_run(session, ws_id, row, request)


@router.get("", name="list")
def list_runs(
    ws_id: UUID, request: Request, cursor: Cursor = None, limit: Limit = 25,
    state: RunState | None = None,
) -> RunSummaryPage:  # fmt: skip
    """The workspace runs, newest first."""
    with database(request)() as session:
        after = cursor_position(ws_id, cursor)
        query = scoped(m.Run, ws_id)
        if state is not None:
            query = query.where(m.Run.state == state.value)
        rows = page_query(session, query, m.Run, limit + 1, after)
        storage = request.app.state.storage
        items = [_summary(session, ws_id, row, storage) for row in rows[:limit]]
    return RunSummaryPage(items=items, next_cursor=cursor_of(ws_id, rows[limit - 1])
                          if len(rows) > limit else None)  # fmt: skip


@router.get("/{run_id}", name="get")
def get_run(ws_id: UUID, run_id: UUID, request: Request) -> api.Run:
    """One run with its nodes."""
    with database(request)() as session:
        return to_run(session, ws_id, _run(session, ws_id, run_id), request)


@router.get("/{run_id}/events", name="events")
def get_run_events(
    ws_id: UUID, run_id: UUID, request: Request, after: Annotated[int, Query(ge=0)] = 0
) -> RunEvents:
    """Events after sequence number `after`. Poll every 1 s, backing off to 5 s."""
    with database(request)() as session:
        _run(session, ws_id, run_id)
        query = scoped(m.RunEvent, ws_id).where(m.RunEvent.run_id == run_id,
                                                 m.RunEvent.seq > after)  # fmt: skip
        rows = session.scalars(query.order_by(m.RunEvent.seq)).all()
    events = [EVENT.validate_python({"seq": e.seq, "type": e.type, "node_id": e.node_id,
                                     "payload": e.payload, "created_at": e.created_at})
              for e in rows]  # fmt: skip
    return RunEvents(events=events, last_seq=rows[-1].seq if rows else after)


def _move(change) -> EngineRun:
    """Apply an engine transition, answering its refusal as the contract's 409."""
    try:
        return change()
    except PlanHashMismatchError as error:
        raise ProblemError(409, "PLAN_HASH_MISMATCH", "The plan changed; review it") from error
    except InvalidTransitionError as error:
        item = ProblemItem(path="state", code="INVALID_STATE_TRANSITION", params=error.params)
        raise ProblemError(409, "INVALID_STATE_TRANSITION", "Not allowed in this state",
                           errors=[item]) from error  # fmt: skip


def _hand_over(session: Session, row: m.Run, at) -> None:
    """Record the new state and give the run to the worker."""
    emit(session, row.id, "state_changed", at, state=row.state)
    enqueue(session, "run_step", {"workspace_id": str(row.workspace_id), "run_id": str(row.id)},
            at)  # fmt: skip


def _ttl(request: Request):
    return request.app.state.settings.approval_ttl


def _run(session: Session, ws_id: UUID, run_id: UUID) -> m.Run:
    row = get(session, m.Run, ws_id, run_id)
    if row is None:
        raise not_found()
    return row


def _title(session: Session, ws_id: UUID, row: m.Run, run: EngineRun) -> str:
    """The files the run read, for the list: `orders.csv · payments.json`. A replay's definition
    keeps the first run's names as labels, so the names come from the run's own files; a file
    deleted since (retention) falls back to its input's label."""
    ids = [UUID(i) for i in row.file_ids]
    names = dict(session.execute(scoped(m.File, ws_id).with_only_columns(
        m.File.id, m.File.display_name).where(m.File.id.in_(ids))).tuples().all())  # fmt: skip
    return " · ".join(names.get(file_id) or i.label or i.name
                      for file_id, i in zip(ids, run.definition.inputs, strict=True))  # fmt: skip


def _summary(session: Session, ws_id: UUID, row: m.Run, storage) -> api.RunSummary:
    run = load_run(session, ws_id, row.id)
    return api.RunSummary(id=row.id, state=row.state, title=_title(session, ws_id, row, run),
                          created_at=row.created_at, finished_at=row.finished_at,
                          summary=summary(session, ws_id, row.id, storage))  # fmt: skip


def _unfinished(issues: list[dict], operations: dict[str, str]) -> list[api.RunNode]:
    """The nodes that failed or were skipped. `run_nodes` records only the ones that finished."""
    states = {RunIssueCode.NODE_FAILED: "FAILED", RunIssueCode.NODE_SKIPPED: "SKIPPED"}
    return [api.RunNode(node_id=i["node_id"], operation_id=operations[i["node_id"]],
                        state=states[i["code"]], attempt=i["params"].get("attempts", 0),
                        error_code=i["params"].get("error"))
            for i in issues if i["code"] in states]  # fmt: skip


def to_run(session: Session, ws_id: UUID, row: m.Run, request: Request) -> api.Run:
    """The run as the API shows it, with its nodes."""
    run = load_run(session, ws_id, row.id)
    operations = {node.id: node.operation.id for node in run.definition.nodes}
    nodes = session.scalars(scoped(m.RunNode, ws_id).where(m.RunNode.run_id == row.id)).all()
    return api.Run(
        id=row.id, state=row.state, plan_hash=row.plan_hash, definition=run.definition,
        draft_id=row.draft_id,
        nodes=[api.RunNode(node_id=n.node_id, operation_id=operations[n.node_id], state=n.state,
                           attempt=n.attempt, started_at=n.started_at, finished_at=n.finished_at,
                           error_code=n.error_code, warnings=n.warnings, rows_in=n.rows_in,
                           rows_out=n.rows_out) for n in nodes]
        + _unfinished(row.issues or [], operations),
        summary=summary(session, ws_id, row.id, request.app.state.storage),
        approved_by=row.approved_by, approved_at=row.approved_at,
        approval_expires_at=approval_expires_at(run, _ttl(request)),
        created_at=row.created_at, finished_at=row.finished_at,
        review_issues=row.issues if row.state == RunState.NEEDS_REVIEW else [],
        failure_issues=row.issues if row.state == RunState.FAILED else [],
    )  # fmt: skip
