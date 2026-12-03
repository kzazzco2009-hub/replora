"""Every table, imported so `Base.metadata` is complete for Alembic and the tests."""

from app.db.models.identity import (
    AuditEvent,
    AuthToken,
    Export,
    Invitation,
    Membership,
    MfaRecoveryCode,
    RateLimit,
    Session,
    UsedRefreshToken,
    User,
    Workspace,
)
from app.db.models.work import (
    Artifact,
    Draft,
    File,
    Job,
    Run,
    RunEvent,
    RunNode,
    Workflow,
    WorkflowVersion,
)

__all__ = [
    "Artifact",
    "AuditEvent",
    "AuthToken",
    "Draft",
    "Export",
    "File",
    "Invitation",
    "Job",
    "Membership",
    "MfaRecoveryCode",
    "RateLimit",
    "Run",
    "RunEvent",
    "RunNode",
    "Session",
    "UsedRefreshToken",
    "User",
    "Workflow",
    "WorkflowVersion",
    "Workspace",
]
