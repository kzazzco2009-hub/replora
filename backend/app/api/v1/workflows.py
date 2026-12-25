"""§8 workflows and replay (docs/api_contract.md, docs/replay_design.md).

A workflow is a name and its immutable versions (P13.1). Version 1 is a valid draft's definition,
pinned with the workflow's id and version, so it has its own `plan_hash`. Delete is soft.
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID, uuid7

from fastapi import APIRouter, Header, Path, Query, Request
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
from app.api.v1.drafts import _facts, _ready_file, checked
from app.api.v1.workflow_models import (
    ColumnSuggestion,
    InputDrift,
    ReplayCheck,
    ReplayCheckRequest,
    Schedule,
    ScheduleSave,
    Workflow,
    WorkflowCreate,
    WorkflowDetail,
    WorkflowPage,
    WorkflowVersion,
    WorkflowVersionCreate,
    WorkflowVersionInfo,
)
from app.auth import audit, limits
from app.auth.access import not_found
from app.core.drift import missing_columns, suggestions
from app.core.plan_hash import plan_hash
from app.core.remap import remap
from app.core.validation import ValidationReport
from app.core.validator import validate
from app.core.workflow import WorkflowDefinition
from app.db import models as m
from app.db.engine_state import load_run
from app.db.repos import cursor_of, get, page_query, scoped
from app.ops.registry import REGISTRY
from app.schedules import next_run

STALE = ProblemError(409, "BASE_VERSION_STALE", "A newer version exists; start from it")
MISMATCH = ProblemError(409, "IDEMPOTENCY_KEY_MISMATCH", "The key was used for another request")
SaveKey = Annotated[
    UUID | None,
    Header(
        alias="Idempotency-Key",
        description="Optional, one per save, reused on retry: a retry answers the same workflow. "
        "A reuse with another name or draft is 409",
    ),
]

router = APIRouter(
    prefix="/workspaces/{ws_id}/workflows",
    tags=["workflows"],
    responses=ERROR_RESPONSES | NOT_FOUND_RESPONSE,
)


@router.post("", status_code=201, name="create")
def create_workflow(
    ws_id: UUID, body: WorkflowCreate, request: Request, idempotency_key: SaveKey = None
) -> Workflow:
    """Save a draft as a workflow (version 1)."""
    key = idempotency_key and str(idempotency_key)
    if key and (saved := _saved(request, ws_id, key, body)):
        return saved
    limits.spend(request, limits.DRAFTS)
    try:
        return _save(request, ws_id, body, key)
    except IntegrityError:  # the same key won a race: answer with its workflow
        if key and (saved := _saved(request, ws_id, key, body)):
            return saved
        raise


def _saved(request: Request, ws_id: UUID, key: str, body: WorkflowCreate) -> Workflow | None:
    """The workflow already saved with this key, or None. 409 if it was another save."""
    with database(request)() as session:
        query = scoped(m.Workflow, ws_id).where(m.Workflow.idempotency_key == key)
        row = session.scalars(query).first()
    if row and (row.name, row.draft_id, row.run_id) != (body.name, body.draft_id, body.run_id):
        raise MISMATCH
    return row and to_workflow(row)


def _save(request: Request, ws_id: UUID, body: WorkflowCreate, key: str | None) -> Workflow:
    user = request.state.caller.user
    with database(request).begin() as session:
        draft = get(session, m.Draft, ws_id, body.draft_id)
        if draft is None:
            raise not_found()
        saved = _ran(session, ws_id, body) if body.run_id else _drafted(session, ws_id, draft)
        flow = m.Workflow(id=uuid7(), workspace_id=ws_id, name=body.name, created_by=user.id,
                          latest_version=1, created_at=now(request), idempotency_key=key,
                          draft_id=draft.id, run_id=body.run_id)  # fmt: skip
        definition = saved.model_copy(update={"workflow_id": flow.id, "workflow_version": 1})
        session.add(flow)
        add_version(session, flow, definition, flow.created_at)
        audit.record(session, "workflow.created", user.id, workspace_id=ws_id,
                     target_type="workflow", target_id=str(flow.id))  # fmt: skip
        return to_workflow(flow)


def _drafted(session: Session, ws_id: UUID, draft: m.Draft) -> WorkflowDefinition:
    """The draft's current definition; 422 with its issues if it is not valid."""
    drafted, report = checked(session, ws_id, draft)
    if not report.valid:
        raise refused(report)
    return drafted.definition


def _ran(session: Session, ws_id: UUID, body: WorkflowCreate) -> WorkflowDefinition:
    """The definition a run of the draft used; 404 if it is not a run of that draft."""
    run = get(session, m.Run, ws_id, body.run_id)
    if run is None or run.draft_id != body.draft_id:
        raise not_found()
    return load_run(session, ws_id, run.id).definition


@router.get("", name="list")
def list_workflows(
    ws_id: UUID,
    request: Request,
    cursor: Cursor = None,
    limit: Limit = 25,
    q: Annotated[str | None, Query(max_length=100, description="Search by name")] = None,
    run_id: Annotated[UUID | None, Query(description="Only those saved from this run")] = None,
) -> WorkflowPage:
    """The workspace workflows, newest first."""
    with database(request)() as session:
        after = cursor_position(ws_id, cursor)
        query = scoped(m.Workflow, ws_id).where(m.Workflow.deleted_at.is_(None))
        if q:
            query = query.where(m.Workflow.name.icontains(q, autoescape=True))
        if run_id:
            query = query.where(m.Workflow.run_id == run_id)
        rows = page_query(session, query, m.Workflow, limit + 1, after)
    more = len(rows) > limit
    rows = rows[:limit]
    return WorkflowPage(items=[to_workflow(row) for row in rows],
                        next_cursor=cursor_of(ws_id, rows[-1]) if more else None)  # fmt: skip


@router.get("/{workflow_id}", name="get")
def get_workflow(ws_id: UUID, workflow_id: UUID, request: Request) -> WorkflowDetail:
    """One workflow with its version history."""
    with database(request)() as session:
        flow = workflow(session, ws_id, workflow_id)
        rows = session.scalars(scoped(m.WorkflowVersion, ws_id)
                               .where(m.WorkflowVersion.workflow_id == flow.id)
                               .order_by(m.WorkflowVersion.version)).all()  # fmt: skip
        versions = [WorkflowVersionInfo(version=v.version, plan_hash=v.plan_hash,
                                        created_at=v.created_at) for v in rows]  # fmt: skip
        planned = _schedule(session, ws_id, flow)
        return WorkflowDetail(**to_workflow(flow).model_dump(), versions=versions,
                              schedule=planned and to_schedule(planned))  # fmt: skip


@router.get("/{workflow_id}/versions/{version}", name="get_version")
def get_workflow_version(
    ws_id: UUID, workflow_id: UUID, version: Annotated[int, Path(ge=1)], request: Request
) -> WorkflowVersion:
    """One immutable version, with its definition."""
    with database(request)() as session:
        return to_version(pinned(session, ws_id, workflow(session, ws_id, workflow_id), version))


@router.post("/{workflow_id}/replay-check", name="replay_check")
def check_replay(
    ws_id: UUID, workflow_id: UUID, body: ReplayCheckRequest, request: Request
) -> ReplayCheck:
    """Compare new files with the latest version's input columns, before a replay run."""
    with database(request)() as session:
        flow = workflow(session, ws_id, workflow_id)
        version = pinned(session, ws_id, flow, flow.latest_version)
        inputs = WorkflowDefinition.model_validate(version.definition).inputs
        found = file_columns(session, request, ws_id, body.file_ids, len(inputs))
    drift = []
    for contract, columns in zip(inputs, found, strict=True):
        if missing := missing_columns(contract.columns, columns):
            offered = [ColumnSuggestion(expected=e, found=f)
                       for e, f in suggestions(missing, columns, contract.columns)]  # fmt: skip
            drift.append(InputDrift(input=contract.name, expected_columns=contract.columns,
                                    found_columns=columns, suggestions=offered))  # fmt: skip
    return ReplayCheck(compatible=not drift, drift=drift)


@router.post("/{workflow_id}/versions", status_code=201, name="create_version")
def create_workflow_version(
    ws_id: UUID, workflow_id: UUID, body: WorkflowVersionCreate, request: Request
) -> WorkflowVersion:
    """A new version from a column mapping. 409 `BASE_VERSION_STALE` if not built on the latest."""
    limits.spend(request, limits.DRAFTS)
    user = request.state.caller.user
    try:
        with database(request).begin() as session:
            flow = workflow(session, ws_id, workflow_id)
            if body.base_version != flow.latest_version:
                raise STALE
            base = pinned(session, ws_id, flow, flow.latest_version)
            definition = WorkflowDefinition.model_validate(base.definition)
            check_mapping(definition, body.mapping)
            definition = remap(definition, body.mapping, REGISTRY)
            report = validate(definition, REGISTRY)
            if not report.valid:
                raise refused(report)
            flow.latest_version = definition.workflow_version
            row = add_version(session, flow, definition, now(request))
            audit.record(session, "workflow.version_created", user.id, workspace_id=ws_id,
                         target_type="workflow", target_id=str(flow.id))  # fmt: skip
            session.flush()
            return to_version(row)
    except IntegrityError:  # another mapping of the same base won the race
        raise STALE from None


@router.delete("/{workflow_id}", status_code=204, name="delete")
def delete_workflow(ws_id: UUID, workflow_id: UUID, request: Request) -> None:
    """Soft delete. Past runs keep their pinned version."""
    user = request.state.caller.user
    with database(request).begin() as session:
        flow = workflow(session, ws_id, workflow_id)
        flow.deleted_at = now(request)
        if planned := _schedule(session, ws_id, flow):
            session.delete(planned)
        audit.record(session, "workflow.deleted", user.id, workspace_id=ws_id,
                     target_type="workflow", target_id=str(flow.id))  # fmt: skip


@router.put("/{workflow_id}/schedule", name="save_schedule")
def save_schedule(ws_id: UUID, workflow_id: UUID, body: ScheduleSave, request: Request) -> Schedule:
    """Run the workflow by itself on these days. Saving approves the latest version's plan for
    every run: 409 `PLAN_HASH_MISMATCH` if it is another plan."""
    at, user = now(request), request.state.caller.user
    try:
        with database(request).begin() as session:
            flow = workflow(session, ws_id, workflow_id)
            version = pinned(session, ws_id, flow, flow.latest_version)
            if version.plan_hash != body.plan_hash:
                raise ProblemError(409, "PLAN_HASH_MISMATCH", "The plan changed; review it")
            expected = len(version.definition["inputs"])
            if len(body.patterns) != expected:
                raise invalid("body.patterns", "INVALID", expected=expected)
            row = _schedule(session, ws_id, flow)
            if row is None:
                row = m.Schedule(workspace_id=ws_id, workflow_id=flow.id, files_since=at)
                session.add(row)
            row.days, row.patterns = sorted(set(body.days)), body.patterns
            row.plan_hash, row.approved_by = body.plan_hash, user.id
            row.next_run_at = next_run(row.days, at)
            audit.record(session, "workflow.scheduled", user.id, workspace_id=ws_id,
                         target_type="workflow", target_id=str(flow.id))  # fmt: skip
            session.flush()
            return to_schedule(row)
    except IntegrityError:  # another save of the same schedule won the race
        raise STALE from None


@router.delete("/{workflow_id}/schedule", status_code=204, name="delete_schedule")
def delete_schedule(ws_id: UUID, workflow_id: UUID, request: Request) -> None:
    """Stop running the workflow by itself. Runs already started go on."""
    with database(request).begin() as session:
        flow = workflow(session, ws_id, workflow_id)
        row = _schedule(session, ws_id, flow)
        if row is None:
            raise not_found()
        session.delete(row)
        audit.record(session, "workflow.unscheduled", request.state.caller.user.id,
                     workspace_id=ws_id, target_type="workflow",
                     target_id=str(flow.id))  # fmt: skip


def _schedule(session: Session, ws_id: UUID, flow: m.Workflow) -> m.Schedule | None:
    query = scoped(m.Schedule, ws_id).where(m.Schedule.workflow_id == flow.id)
    return session.scalars(query).one_or_none()


def to_schedule(row: m.Schedule) -> Schedule:
    return Schedule(plan_hash=row.plan_hash, days=row.days, patterns=row.patterns,
                    approved_by=row.approved_by, next_run_at=row.next_run_at,
                    last_at=row.last_at, last_outcome=row.last_outcome,
                    last_run_id=row.last_run_id)  # fmt: skip


def workflow(session: Session, ws_id: UUID, workflow_id: UUID) -> m.Workflow:
    """A workflow of this workspace that isn't deleted, or 404."""
    row = get(session, m.Workflow, ws_id, workflow_id)
    if row is None or row.deleted_at is not None:
        raise not_found()
    return row


def pinned(session: Session, ws_id: UUID, flow: m.Workflow, version: int) -> m.WorkflowVersion:
    """One version of the workflow, or 404."""
    versions = scoped(m.WorkflowVersion, ws_id).where(m.WorkflowVersion.workflow_id == flow.id)
    row = session.scalars(versions.where(m.WorkflowVersion.version == version)).first()
    if row is None:
        raise not_found()
    return row


def file_columns(session: Session, request: Request, ws_id: UUID, file_ids: list[UUID],
                 inputs: int) -> list[list[str]]:  # fmt: skip
    """Each new file's columns. `file_ids[i]` feeds input `i`, so the counts must match."""
    if len(file_ids) != inputs:
        raise invalid("body.file_ids", "INVALID", expected=inputs)
    rows = [_ready_file(session, ws_id, file_id) for file_id in file_ids]
    return [[c.name for c in _facts(request, row, index).columns] for index, row in enumerate(rows)]


def check_mapping(definition: WorkflowDefinition, mapping: dict[str, dict[str, str]]) -> None:
    """422 unless every input and expected column exists, and no found column is used twice."""
    if not mapping:
        raise invalid("body.mapping", "INVALID")
    columns = {contract.name: contract.columns for contract in definition.inputs}
    for name, renames in mapping.items():
        path = f"body.mapping.{name}"
        if name not in columns or not renames:
            raise invalid(path, "INVALID")
        used = set()
        for expected, found in renames.items():
            if expected not in columns[name] or found in used:
                raise invalid(f"{path}.{expected}", "INVALID")
            used.add(found)


def refused(report: ValidationReport) -> ProblemError:
    items = [ProblemItem(path=i.path, code=i.code, params=i.params) for i in report.errors]
    return ProblemError(422, "DRAFT_INVALID", "The draft is not valid", errors=items)


def add_version(session: Session, flow: m.Workflow, definition: WorkflowDefinition,
                at: datetime) -> m.WorkflowVersion:  # fmt: skip
    """Store the definition as the workflow's version `definition.workflow_version`."""
    row = m.WorkflowVersion(workflow_id=flow.id, version=definition.workflow_version,
                            definition=definition.model_dump(mode="json"),
                            plan_hash=plan_hash(definition), created_at=at)  # fmt: skip
    session.add(row)
    return row


def to_version(row: m.WorkflowVersion) -> WorkflowVersion:
    return WorkflowVersion(workflow_id=row.workflow_id, version=row.version,
                           definition=row.definition, plan_hash=row.plan_hash,
                           created_at=row.created_at)  # fmt: skip


def to_workflow(row: m.Workflow) -> Workflow:
    return Workflow(id=row.id, name=row.name, latest_version=row.latest_version,
                    created_by=row.created_by, created_at=row.created_at)  # fmt: skip
