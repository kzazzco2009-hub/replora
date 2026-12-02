"""One AI planning request (Phase 12): budget, audit, the call, then the template as fallback.

No database transaction is open while the AI answers.
"""

from dataclasses import dataclass
from uuid import UUID

from fastapi import Request

from app.api.problem import ProblemError
from app.api.session import database, now
from app.api.v1.draft_models import AiDisclosure, DraftCreate
from app.auth import audit
from app.core.draft import WorkflowDraft
from app.core.planner.template import TEMPLATES, FileFacts, plan
from app.core.planner_codes import PlannerCode
from app.core.validation import Issue
from app.ops.shared import SharedFile
from app.planner import budget
from app.planner.ai import plan_with_ai
from app.planner.openrouter import PlannerFailed
from app.planner.prompt import sent_fields

NOTHING_SENT = AiDisclosure(sent_fields=[], samples_sent=False)


@dataclass(frozen=True)
class Planned:
    draft: WorkflowDraft
    planner: str
    disclosure: AiDisclosure


def plan_request(request: Request, ws_id: UUID, draft_id: UUID, body: DraftCreate,
                 facts: list[FileFacts], shared: list[SharedFile] | None,
                 sizes: list[int]) -> Planned:  # fmt: skip
    """The AI's draft, or a template's with `AI_FALLBACK`. `shared` is None: nothing may leave."""
    client = request.app.state.planner
    if client is None or shared is None:
        return Planned(_fallback(body, facts), "template", NOTHING_SENT)
    fields = sent_fields(shared)
    disclosure = AiDisclosure(sent_fields=fields, samples_sent="sample_rows" in fields)
    _open_call(request, ws_id, draft_id, disclosure.samples_sent)
    user = request.state.caller.user
    try:
        draft, tokens = plan_with_ai(client, body.prompt, shared, sizes, user.locale)
    except PlannerFailed as failed:
        _spend(request, ws_id, failed.tokens)
        return Planned(_fallback(body, facts), "template", disclosure)
    _spend(request, ws_id, tokens)
    return Planned(draft, "ai", disclosure)


def _open_call(request: Request, ws_id: UUID, draft_id: UUID, samples: bool) -> None:
    """Refuse over the budget, or record the call and its consent before anything leaves (S-72)."""
    with database(request).begin() as session:
        wait = budget.wait(session, ws_id, now(request))
        if wait is not None:
            headers = {"Retry-After": str(wait)}
            raise ProblemError(429, "PLANNER_BUDGET_EXCEEDED", "Today's AI budget is used", headers)
        audit.record(session, "planner.called", request.state.caller.user.id, workspace_id=ws_id,
                     target_type="draft", target_id=str(draft_id),
                     detail="samples" if samples else "metadata")  # fmt: skip


def _spend(request: Request, ws_id: UUID, tokens: int) -> None:
    with database(request).begin() as session:
        budget.spend(session, ws_id, tokens, now(request))


def _fallback(body: DraftCreate, facts: list[FileFacts]) -> WorkflowDraft:
    template = body.template_id if body.template_id in TEMPLATES else None
    template = template or ("reconcile" if len(facts) == 2 else "merge")
    try:
        draft = plan(template, facts)
    except ValueError as error:
        raise ProblemError(503, "PLANNER_UNAVAILABLE", "The AI planner is unavailable") from error
    warning = Issue(code=PlannerCode.AI_FALLBACK, path="")
    return draft.model_copy(update={"warnings": [warning, *draft.warnings]})
