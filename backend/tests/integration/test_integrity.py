"""S-16: stored bytes are checked against their recorded SHA-256 whenever the server reads them."""

from datetime import UTC, datetime

import pytest
from sqlalchemy import select
from test_worker import approved_run, drain, get
from web import reconciled, signed_in, upload

from app.db import models as m
from app.worker import work_once


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def stored(web, model, **where) -> str:
    with web.app.state.sessions() as session:
        return session.scalars(select(model).filter_by(**where)).one().storage_key


def damage(web, key: str, how: str) -> None:
    if how == "changed":
        web.app.state.storage.put(key, b"order_id,amount\nO-101,999\n")
    else:
        web.app.state.storage.delete(key)


def issues(web) -> list[dict]:
    with web.app.state.sessions() as session:
        return session.scalars(select(m.Run)).one().issues


def work_once_more(web) -> bool:
    return work_once(web.app.state.sessions, web.app.state.storage, lambda: datetime.now(UTC))


@pytest.mark.parametrize("how", ["changed", "gone"])
def test_a_damaged_input_file_fails_the_run_and_ends_its_job(web, how):
    run = approved_run(web)
    damage(web, stored(web, m.File, display_name="orders.csv"), how)

    drain(web)

    done = get(web, run)
    assert done["state"] == "FAILED"
    [issue] = issues(web)
    assert (issue["code"], issue["path"], issue["params"]["error"]) == (
        "NODE_FAILED", "inputs/0", "FILE_INTEGRITY")  # fmt: skip
    with web.app.state.sessions() as session:
        assert {job.status for job in session.scalars(select(m.Job))} == {"done"}


def test_an_input_file_deleted_after_approval_fails_the_run(web):
    run = approved_run(web)
    files = web.get(f"/api/v1/workspaces/{web.ws}/files").json()["items"]
    [orders] = [f for f in files if f["display_name"] == "orders.csv"]
    assert web.delete(f"/api/v1/workspaces/{web.ws}/files/{orders['id']}").status_code == 204

    drain(web)

    assert get(web, run)["state"] == "FAILED"


def test_a_damaged_artifact_fails_the_node_that_reads_it(web):
    run = approved_run(web)
    assert work_once_more(web) and work_once_more(web)  # left and right are parsed
    damage(web, stored(web, m.Artifact, node_id="left"), "changed")

    drain(web)

    done = get(web, run)
    assert done["state"] == "FAILED"
    failed = next(i for i in issues(web) if i["code"] == "NODE_FAILED")
    assert (failed["node_id"], failed["params"]["error"]) == ("compare", "FILE_INTEGRITY")


def test_a_cancelled_run_with_a_damaged_input_is_still_cancelled(web):
    run = approved_run(web)
    damage(web, stored(web, m.File, display_name="orders.csv"), "changed")
    web.post(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/cancel")

    drain(web)

    assert get(web, run)["state"] == "CANCELLED"


def test_a_damaged_report_is_not_previewed_and_gives_no_counts(web):
    run = reconciled(web)
    runs = f"/api/v1/workspaces/{web.ws}/runs"
    [report] = web.get(f"{runs}/{run['id']}/outputs").json()
    damage(web, stored(web, m.Artifact, node_id="report"), "changed")
    damage(web, stored(web, m.Artifact, node_id="compare"), "changed")

    web._transport.raise_server_exceptions = False
    for path in ("preview", "rows/0/lineage"):
        response = web.get(f"{runs}/{run['id']}/outputs/{report['id']}/{path}")
        assert (response.status_code, response.json()["code"]) == (500, "INTERNAL_ERROR")
    listed = web.get(runs)
    assert (listed.status_code, listed.json()["items"][0]["summary"]) == (200, None)


def test_a_draft_is_not_planned_on_a_damaged_file(web):
    files = [upload(web, name, b"order_id,amount\nA,1\n") for name in ("a.csv", "b.csv")]
    damage(web, stored(web, m.File, display_name="b.csv"), "changed")

    body = {"file_ids": [f["id"] for f in files], "planner": "template",
            "template_id": "reconcile"}  # fmt: skip
    response = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body)

    assert response.status_code == 422
    [error] = response.json()["errors"]
    assert (error["path"], error["code"]) == ("body.file_ids.1", "FILE_INTEGRITY")
