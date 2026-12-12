"""§6 templates and drafts (docs/api_contract.md): the TemplatePlanner on the workspace's files.

With `planner: "ai"`, `app.api.v1.ai_drafts` plans the draft instead (Phase 12).
"""

import json
from typing import Annotated, Any
from uuid import UUID, uuid7

from fastapi import APIRouter, Header, Request, Response
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.orm.exc import StaleDataError

from app.api.caching import etag_of
from app.api.problem import (
    ERROR_RESPONSES,
    NOT_FOUND_RESPONSE,
    PLANNER_RESPONSE,
    PRECONDITION_RESPONSES,
    ProblemError,
    invalid,
)
from app.api.session import database
from app.api.v1.ai_drafts import NOTHING_SENT, Planned, plan_request
from app.api.v1.draft_models import (
    AiDisclosure,
    Draft,
    DraftCreate,
    DraftUpdate,
    Template,
    TemplateInput,
)
from app.api.v1.operations import CACHED_FOR_AN_HOUR
from app.auth import limits
from app.auth.access import not_found
from app.core.draft import WorkflowDraft
from app.core.engine.executor import OperationError
from app.core.plan_hash import plan_hash
from app.core.planner.template import TEMPLATES, plan
from app.core.validation import ValidationReport
from app.core.validator import validate
from app.db import models as m
from app.db.repos import get, scoped
from app.ops.facts import PARSERS, file_facts
from app.ops.registry import REGISTRY
from app.ops.shared import HeaderLooksLikeData, SharedFile, shared_file
from app.storage.verified import read_verified


def with_etag(status: int) -> dict[int | str, dict[str, Any]]:
    """Document the `ETag` that every `Draft` response carries; send it back as `If-Match`."""
    etag = {"description": "Send back as `If-Match` on PATCH", "schema": {"type": "string"}}
    return {status: {"headers": {"ETag": etag}}}


templates = APIRouter(tags=["templates"], responses=CACHED_FOR_AN_HOUR)
drafts = APIRouter(
    prefix="/workspaces/{ws_id}/drafts",
    tags=["drafts"],
    responses=ERROR_RESPONSES | NOT_FOUND_RESPONSE,
)


@templates.get("/templates", name="list")
def list_templates() -> list[Template]:
    """The TemplatePlanner's templates (P3.9), for the template picker."""
    return [
        Template(id=spec.id, title_key=spec.title_key, description_key=spec.description_key,
                 required_inputs=[TemplateInput(title_key=f"templates.{spec.id}.inputs.{i}",
                                                artifact_type=kind)
                                  for i, kind in enumerate(spec.required_inputs)])
        for spec in TEMPLATES.values()
    ]  # fmt: skip


@drafts.post("", status_code=201, name="create", responses=with_etag(201) | PLANNER_RESPONSE)
def create_draft(ws_id: UUID, body: DraftCreate, request: Request, response: Response) -> Draft:
    """Plan a workflow from files and a template or prompt. Validated, not yet approved."""
    if body.planner == "ai" and not body.prompt.strip():
        raise invalid("body.prompt", "MISSING")
    if body.planner == "template" and body.template_id not in TEMPLATES:
        raise invalid("body.template_id", "MISSING" if body.template_id is None else "INVALID")
    limits.spend(request, limits.DRAFTS)
    draft_id = uuid7()
    with database(request)() as session:
        files = [_ready_file(session, ws_id, file_id) for file_id in body.file_ids]
        facts = [_facts(request, row, index) for index, row in enumerate(files)]
        shared = _shared(request, files, body.share_samples) if body.planner == "ai" else None
        sizes = [row.size for row in files]
    if body.planner == "ai":
        made = plan_request(request, ws_id, draft_id, body, facts, shared, sizes)
    else:
        made = _from_template(body, facts)
    with database(request).begin() as session:
        row = m.Draft(id=draft_id, workspace_id=ws_id, created_by=request.state.caller.user.id,
                      prompt=body.prompt, draft=made.draft.model_dump(mode="json"),
                      file_ids=[str(file_id) for file_id in body.file_ids],
                      plan_hash=plan_hash(made.draft.definition), planner=made.planner,
                      sent_fields=",".join(made.disclosure.sent_fields) or None)  # fmt: skip
        session.add(row)
        session.flush()
        return _answer(session, ws_id, row, response)


def _from_template(body: DraftCreate, facts: list) -> Planned:
    try:
        return Planned(plan(body.template_id, facts), "template", NOTHING_SENT)
    except ValueError as error:
        raise invalid("body.file_ids", "INVALID", count=len(facts)) from error


def _shared(request: Request, files: list[m.File], consent: bool) -> list[SharedFile] | None:
    """What may leave for the AI; None when a file has no header row."""
    try:
        return [shared_file(row.display_name, row.detected_type, _content(request, row), consent)
                for row in files]  # fmt: skip
    except HeaderLooksLikeData:
        return None


def _content(request: Request, row: m.File) -> bytes:
    return read_verified(request.app.state.storage, row.storage_key, row.sha256)


@drafts.get("/{draft_id}", name="get", responses=with_etag(200))
def get_draft(ws_id: UUID, draft_id: UUID, request: Request, response: Response) -> Draft:
    """One draft."""
    with database(request)() as session:
        return _answer(session, ws_id, _draft(session, ws_id, draft_id), response)


@drafts.patch("/{draft_id}", name="update", responses=with_etag(200) | PRECONDITION_RESPONSES)
def update_draft(
    ws_id: UUID,
    draft_id: UUID,
    body: DraftUpdate,
    request: Request,
    response: Response,
    if_match: Annotated[
        str | None,
        Header(alias="If-Match", description="The draft's `ETag`. Required: 428 when missing"),
    ] = None,
) -> Draft:
    """Replace the whole definition. It is re-validated and gets a new `plan_hash`.

    The planner's warnings were about its own choices, so the edited draft drops them.
    """
    if if_match is None:
        raise ProblemError(428, "PRECONDITION_REQUIRED", "If-Match is required")
    stale = ProblemError(412, "PRECONDITION_FAILED", "The draft changed; reload it")
    try:
        with database(request).begin() as session:
            row = _draft(session, ws_id, draft_id)
            if _etag(_view(session, ws_id, row)) != if_match:
                raise stale
            old = WorkflowDraft.model_validate(row.draft)
            edited = WorkflowDraft(definition=body.definition, explanation=old.explanation)
            row.draft, row.plan_hash = edited.model_dump(mode="json"), plan_hash(body.definition)
            flag_modified(row, "draft")  # an unchanged draft still runs the version check
            session.flush()
            return _answer(session, ws_id, row, response)
    except StaleDataError as error:
        raise stale from error


def _etag(draft: Draft) -> str:
    """The tag of the whole representation: it moves whenever any field does, not only the plan.

    Keys are sorted, because JSONB doesn't keep the order they were written in.
    """
    canonical = json.dumps(draft.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return etag_of(canonical.encode())


def _draft(session: Session, ws_id: UUID, draft_id: UUID) -> m.Draft:
    row = get(session, m.Draft, ws_id, draft_id)
    if row is None:
        raise not_found()
    return row


def _ready_file(session: Session, ws_id: UUID, file_id: UUID) -> m.File:
    row = get(session, m.File, ws_id, file_id)
    if row is None or row.status != "ready":
        raise not_found()
    return row


def _facts(request: Request, row: m.File, index: int):
    if row.detected_type not in PARSERS:
        raise invalid(f"body.file_ids.{index}", "INVALID", detected_type=row.detected_type)
    try:
        return file_facts(row.display_name, row.detected_type, _content(request, row))
    except OperationError as error:
        raise invalid(f"body.file_ids.{index}", error.code, **error.params) from error


def checked(session: Session, ws_id: UUID, row: m.Draft) -> tuple[WorkflowDraft, ValidationReport]:
    """The draft and its validation now, against its files, with the planner's warnings."""
    drafted = WorkflowDraft.model_validate(row.draft)
    ids = [UUID(value) for value in row.file_ids]
    sizes = session.scalars(scoped(m.File, ws_id).where(m.File.id.in_(ids))).all()
    report = validate(drafted.definition, REGISTRY, [f.size for f in sizes])
    return drafted, report.model_copy(update={"warnings": [*report.warnings, *drafted.warnings]})


def _answer(session: Session, ws_id: UUID, row: m.Draft, response: Response) -> Draft:
    """The draft as the API shows it, with its `ETag` set."""
    draft = _view(session, ws_id, row)
    response.headers["ETag"] = _etag(draft)
    return draft


def _view(session: Session, ws_id: UUID, row: m.Draft) -> Draft:
    drafted, report = checked(session, ws_id, row)
    sent = row.sent_fields.split(",") if row.sent_fields else []
    disclosure = AiDisclosure(sent_fields=sent, samples_sent="sample_rows" in sent)
    return Draft(id=row.id, prompt=row.prompt, planner=row.planner,
                 definition=drafted.definition, plan_hash=row.plan_hash,
                 explanation=drafted.explanation,
                 ai_disclosure=disclosure,
                 validation=report, created_at=row.created_at)  # fmt: skip
