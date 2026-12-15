"""D11 and S-29: nothing stays in storage past its period, its account or its workspace."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from sqlalchemy import select
from test_housekeeping import sweep
from web import reconciled, signed_in, upload

from app.auth.privacy import purge_deleted
from app.core.artifact_type import ArtifactType
from app.core.artifacts import ArtifactLineage
from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.db import models as m
from app.db.engine_state import DbArtifactStore

MINUTE = timedelta(minutes=1)


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def after(**period) -> datetime:
    return datetime.now(UTC) + timedelta(**period)


def made_at(web, model, *where) -> tuple[datetime, datetime]:
    """The oldest and newest `created_at`: a period is measured from these, not from the clock,
    so a slow setup (a remote database) cannot age a record past the margin."""
    with web.app.state.sessions() as session:
        stamps = session.scalars(select(model.created_at).where(*where)).all()
    return min(stamps), max(stamps)


def keys(web, *where) -> list[str]:
    with web.app.state.sessions() as session:
        return list(session.scalars(select(m.Artifact.storage_key).where(*where)))


def left(web, stored: list[str]) -> list[str]:
    return [key for key in stored if web.app.state.storage.exists(key)]


def outputs_url(web, run: dict) -> str:
    return f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/outputs"


def test_outputs_are_deleted_after_90_days(web):
    reconciled(web)
    made = keys(web, m.Artifact.node_id.is_not(None))
    assert made
    oldest, newest = made_at(web, m.Artifact, m.Artifact.node_id.is_not(None))

    sweep(web, oldest + timedelta(days=90) - MINUTE)
    assert left(web, made) == made
    sweep(web, newest + timedelta(days=90))

    assert left(web, made) == []
    assert keys(web) == []


def test_a_run_is_still_readable_without_its_outputs(web):
    run = reconciled(web)
    sweep(web, after(days=90))

    assert web.get(outputs_url(web, run)).json() == []
    shown = web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}")
    assert (shown.status_code, shown.json()["state"]) == (200, "SUCCEEDED")
    assert web.get(f"/api/v1/workspaces/{web.ws}/runs").status_code == 200


def test_lineage_is_404_when_the_report_it_reads_is_gone(web):
    run = reconciled(web)
    [csv] = [o for o in web.get(outputs_url(web, run)).json() if o["format"] == "csv"]
    with web.app.state.sessions.begin() as session:
        report = ArtifactType.COMPARISON_REPORT
        session.delete(session.scalars(select(m.Artifact).filter_by(type=report)).one())

    assert web.get(f"{outputs_url(web, run)}/{csv['id']}/rows/0/lineage").status_code == 404


def test_a_runs_copies_of_its_inputs_go_with_the_files_after_30_days(web):
    run = reconciled(web)
    copies = keys(web, m.Artifact.node_id.is_(None))
    assert len(copies) == 2

    sweep(web, after(days=30) + MINUTE)

    assert left(web, copies) == []
    assert keys(web, m.Artifact.node_id.is_(None)) == []
    assert web.get(outputs_url(web, run)).json() != []


def test_reading_a_deleted_artifact_is_a_file_integrity_error(web):
    store = DbArtifactStore(web.app.state.sessions, UUID(web.ws), web.app.state.storage)
    ref = store.put(Data(b"x", "csv", {}), ArtifactType.RAW_FILE, ArtifactLineage())
    with web.app.state.sessions.begin() as session:
        session.delete(session.scalars(select(m.Artifact)).one())

    with pytest.raises(OperationError, match="FILE_INTEGRITY"):
        store.read(ref)


def test_an_export_is_deleted_after_90_days(web):
    url, key = exported(web)
    made, _ = made_at(web, m.Export)

    sweep(web, made + timedelta(days=90) - MINUTE)
    assert left(web, [key])
    sweep(web, made + timedelta(days=90))

    assert left(web, [key]) == []
    assert web.get(url).status_code == 404


def exported(web) -> tuple[str, str]:
    export_id = web.post("/api/v1/auth/me/export").json()["export_id"]
    user = web.get("/api/v1/auth/me").json()["id"]
    return f"/api/v1/auth/me/export/{export_id}", f"exports/{user}/{export_id}"


def test_the_account_purge_leaves_no_bytes(web):
    reconciled(web)
    _, export = exported(web)
    with web.app.state.sessions.begin() as session:
        files = list(session.scalars(select(m.File.storage_key)))
        session.scalars(select(m.User)).one().deleted_at = datetime.now(UTC)
    stored = [*files, *keys(web), export]
    assert left(web, stored) == stored

    # One day in, so that only the account purge can be what deletes them.
    with web.app.state.sessions.begin() as session:
        assert purge_deleted(session, web.app.state.storage, after(days=1), timedelta(days=1)) == 1

    assert left(web, stored) == []


def test_deleting_a_workspace_deletes_its_bytes(web):
    web.ws = web.post("/api/v1/workspaces", json={"name": "Team"}).json()["id"]
    reconciled(web)
    with web.app.state.sessions() as session:
        stored = [*session.scalars(select(m.File.storage_key)), *keys(web)]
    assert left(web, stored) == stored

    assert web.delete(f"/api/v1/workspaces/{web.ws}").status_code == 204

    assert left(web, stored) == []


def test_another_workspaces_bytes_stay(web):
    mine = upload(web, "mine.csv", b"a\n1\n")["id"]
    other = web.post("/api/v1/workspaces", json={"name": "Team"}).json()["id"]

    web.delete(f"/api/v1/workspaces/{other}")

    assert left(web, [f"{web.ws}/{mine}"])


def test_audit_events_are_deleted_after_a_year(web):
    oldest, newest = made_at(web, m.AuditEvent)
    sweep(web, oldest + timedelta(days=365) - MINUTE)
    with web.app.state.sessions() as session:
        assert session.scalars(select(m.AuditEvent)).all() != []

    sweep(web, newest + timedelta(days=365))

    with web.app.state.sessions() as session:
        assert session.scalars(select(m.AuditEvent)).all() == []
