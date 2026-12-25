"""Request and response bodies for §8 workflows and replay (docs/api_contract.md)."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import Field

from app.api.models import ApiModel, Page
from app.api.v1.draft_models import WorkflowDefinition
from app.api.v1.run_models import PlanHash
from app.schedules import ScheduleOutcome

Pattern = Annotated[str, Field(min_length=1, max_length=100)]
FileIds = Annotated[list[UUID], Field(min_length=1, max_length=10)]


class WorkflowCreate(ApiModel):
    """Save a draft as version 1 of a new workflow."""

    name: Annotated[str, Field(min_length=1, max_length=100)]
    draft_id: UUID
    run_id: UUID | None = Field(
        default=None,
        description="A run of this draft: save the definition it ran (with its review answers) "
        "instead of the draft's current one. 404 if it is not a run of `draft_id` (CR 2026-12-08)",
    )


class Workflow(ApiModel):
    id: UUID
    name: str
    latest_version: int
    created_by: UUID
    created_at: datetime


class WorkflowPage(Page[Workflow]):
    pass


class WorkflowVersionInfo(ApiModel):
    version: int
    plan_hash: PlanHash
    created_at: datetime


class ScheduleSave(ApiModel):
    """When the workflow runs by itself, and on which files (docs/ops_schedules_design.md)."""

    plan_hash: PlanHash = Field(description="The latest version's plan, approved for every run")
    days: Annotated[list[Annotated[int, Field(ge=1, le=7)]], Field(min_length=1, max_length=7)] = (
        Field(description="ISO week days in UTC, 1 is Monday")
    )
    patterns: Annotated[list[Pattern], Field(min_length=1, max_length=10)] = Field(
        description="One file name pattern per input, in order: `*` and `?`, letter case ignored"
    )


class Schedule(ScheduleSave):
    approved_by: UUID | None
    next_run_at: datetime | None = Field(description="`null` once it has stopped")
    last_at: datetime | None
    last_outcome: ScheduleOutcome | None
    last_run_id: UUID | None


class WorkflowDetail(Workflow):
    versions: list[WorkflowVersionInfo]
    schedule: Schedule | None = None


class WorkflowVersion(ApiModel):
    """Immutable once created (P13.1)."""

    workflow_id: UUID
    version: int
    definition: WorkflowDefinition
    plan_hash: PlanHash
    created_at: datetime


class ReplayCheckRequest(ApiModel):
    file_ids: FileIds


class ColumnSuggestion(ApiModel):
    """A likely match for a missing column, offered in the mapping editor."""

    expected: str
    found: str


class InputDrift(ApiModel):
    input: str = Field(description="The workflow input whose columns differ")
    expected_columns: list[str]
    found_columns: list[str]
    suggestions: list[ColumnSuggestion]


class ReplayCheck(ApiModel):
    compatible: bool
    drift: list[InputDrift]


class WorkflowVersionCreate(ApiModel):
    """A new version from a column mapping; it needs a new approval (P13.3).

    An input left out of `mapping` keeps its columns. An unknown input or column is a 422.
    """

    base_version: Annotated[int, Field(ge=1)]
    mapping: dict[str, dict[str, str]] = Field(
        description="Per input (as in `InputDrift.input`): expected column → column found"
    )
