"""What is deleted from storage and the database, and when (D11, S-29).

Uploads, with each run's copies of them, last 30 days (P6.6). Outputs and account exports last
90 days, and the audit log 1 year. Rate-limit counters last a day, and invitations 30 days after
they end, so no email or its hash outlives the account for long. A deleted workspace or account
takes its bytes with it.
"""

from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db import models as m
from app.db.repos import scoped

OUTPUT_RETENTION = timedelta(days=90)
AUDIT_RETENTION = timedelta(days=365)
RATE_LIMIT_RETENTION = timedelta(days=1)
INVITATION_RETENTION = timedelta(days=30)


def purge_expired(session: Session, storage, now: datetime) -> int:
    """P6.6: delete files past `expires_at` and the runs' copies of them. The count of files."""
    files = session.scalars(select(m.File).where(m.File.expires_at <= now)).all()
    for file in files:
        copies = scoped(m.Artifact, file.workspace_id).where(
            m.Artifact.node_id.is_(None),
            m.Artifact.source["file_id"].as_string() == str(file.id))  # fmt: skip
        _drop(session, storage, session.scalars(copies))
        _drop(session, storage, [file])
    return len(files)


def purge_outputs(session: Session, storage, now: datetime) -> int:
    """Delete what runs and exports made more than 90 days ago. The count."""
    limit = now - OUTPUT_RETENTION
    made = session.scalars(select(m.Artifact).where(m.Artifact.created_at <= limit)).all()
    exports = session.scalars(select(m.Export).where(m.Export.created_at <= limit)).all()
    _drop(session, storage, [*made, *exports])
    return len(made) + len(exports)


def purge_audit(session: Session, now: datetime) -> int:
    """Delete audit events older than a year. The count."""
    old = m.AuditEvent.created_at <= now - AUDIT_RETENTION
    return session.execute(delete(m.AuditEvent).where(old)).rowcount


def purge_rate_limits(session: Session, now: datetime) -> int:
    """Delete rate-limit counters a day after their window began (the longest window is 1 h)."""
    old = m.RateLimit.window_start <= now - RATE_LIMIT_RETENTION
    return session.execute(delete(m.RateLimit).where(old)).rowcount


def purge_invitations(session: Session, now: datetime) -> int:
    """Delete invitations 30 days after they were accepted, revoked or expired. The count."""
    ended = func.coalesce(m.Invitation.accepted_at, m.Invitation.revoked_at,
                          m.Invitation.expires_at)  # fmt: skip
    return session.execute(delete(m.Invitation).where(ended <= now - INVITATION_RETENTION)).rowcount


def purge_workspace(session: Session, storage, workspace: m.Workspace) -> None:
    """Delete a workspace with the bytes of its files and outputs."""
    for model in (m.File, m.Artifact):
        _drop_bytes(storage, session.scalars(scoped(model, workspace.id)))
    session.delete(workspace)


def purge_exports(session: Session, storage, user_id: UUID) -> None:
    """Delete every export of a user."""
    _drop(session, storage, session.scalars(select(m.Export).where(m.Export.user_id == user_id)))


def _drop(session: Session, storage, rows) -> None:
    for row in rows:
        storage.delete(row.storage_key)
        session.delete(row)


def _drop_bytes(storage, rows) -> None:
    for row in rows:
        storage.delete(row.storage_key)
