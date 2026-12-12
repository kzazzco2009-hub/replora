"""P13.2 runs from a saved workflow version on new files (T13.2, T13.3 first half)."""

import json
from uuid import UUID, uuid4

import pytest
from web import signed_in, upload

from app.db import models as m
from app.db.engine import make_engine, make_sessions
from app.worker import work_once

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    client.db_url = db_url
    return client


def files(web, orders=ORDERS):
    return [upload(web, "orders.csv", orders)["id"], upload(web, "payments.json", PAYMENTS)["id"]]


def runs(web, path=""):
    return f"/api/v1/workspaces/{web.ws}/runs{path}"


def post_run(web, body, key=None):
    return web.post(runs(web), json=body, headers={"Idempotency-Key": key or str(uuid4())})


def finish(web, run):
    web.post(runs(web, f"/{run['id']}/approve"), json={"plan_hash": run["plan_hash"]},
             headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    while work_once(web.app.state.sessions, web.app.state.storage):
        pass
    return web.get(runs(web, f"/{run['id']}")).json()


def saved_after_a_run(web):
    """A draft run to the end, then saved as a workflow: the first run and the workflow."""
    body = {"file_ids": files(web), "planner": "template", "template_id": "reconcile"}
    draft = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()
    first = finish(web, post_run(web, {"draft_id": draft["id"]}).json())
    flows = f"/api/v1/workspaces/{web.ws}/workflows"
    flow = web.post(flows, json={"name": "Reconcile", "draft_id": draft["id"]}).json()
    return first, flow


def replay(web, flow, file_ids, version=1, key=None):
    body = {"workflow_id": flow["id"], "version": version, "file_ids": file_ids}
    return post_run(web, body, key)


def report_hashes(web, run):
    items = web.get(runs(web, f"/{run['id']}/outputs")).json()
    with make_sessions(make_engine(web.db_url))() as session:
        return {i["name"]: session.get(m.Artifact, UUID(i["id"])).sha256 for i in items}


def test_a_replay_on_compatible_files_runs_the_pinned_plan_to_the_same_report(web):
    first, flow = saved_after_a_run(web)
    version = web.get(f"/api/v1/workspaces/{web.ws}/workflows/{flow['id']}/versions/1").json()

    response = replay(web, flow, files(web))

    assert response.status_code == 201
    run = response.json()
    assert (run["state"], run["plan_hash"]) == ("AWAITING_APPROVAL", version["plan_hash"])
    assert run["definition"] == version["definition"]
    done = finish(web, run)
    assert done["state"] == first["state"] == "SUCCEEDED"
    assert report_hashes(web, done) == report_hashes(web, first)
    with make_sessions(make_engine(web.db_url))() as session:
        row = session.get(m.Run, UUID(run["id"]))
        assert row.draft_id is None
        assert row.definition == version["definition"]  # pinned on the run, like a draft run
        assert session.get(m.WorkflowVersion, row.workflow_version_id).version == 1


def test_a_replay_is_listed_under_the_files_it_read(web):
    """The saved definition keeps the first run's file names as input labels; the runs list
    must name the files this run actually read."""
    _, flow = saved_after_a_run(web)
    new = [upload(web, "december_orders.csv", ORDERS)["id"],
           upload(web, "december_payments.json", PAYMENTS)["id"]]  # fmt: skip

    run = replay(web, flow, new).json()

    listed = {r["id"]: r["title"] for r in web.get(runs(web)).json()["items"]}
    assert listed[run["id"]] == "december_orders.csv · december_payments.json"


def test_a_renamed_column_stops_the_replay_for_review(web):
    _, flow = saved_after_a_run(web)

    run = replay(web, flow, files(web, orders=b"Order ID,amount\nO-101,100\n")).json()

    assert run["state"] == "NEEDS_REVIEW"
    assert [(i["code"], i["params"]) for i in run["review_issues"]] == [
        ("INPUT_COLUMNS_MISSING", {"input": "left_file", "missing": ["order_id"]})
    ]
    approve = web.post(runs(web, f"/{run['id']}/approve"), json={"plan_hash": run["plan_hash"]},
                       headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    assert (approve.status_code, approve.json()["code"]) == (409, "INVALID_STATE_TRANSITION")
    cancelled = web.post(runs(web, f"/{run['id']}/cancel"))
    assert cancelled.json()["state"] == "CANCELLED"


def test_the_same_key_gives_the_same_run_and_another_body_409(web):
    _, flow = saved_after_a_run(web)
    ids, key = files(web), str(uuid4())

    first, again = replay(web, flow, ids, key=key).json(), replay(web, flow, ids, key=key)
    clash = replay(web, flow, files(web), key=key)

    assert (again.status_code, again.json()["id"]) == (201, first["id"])
    assert (clash.status_code, clash.json()["code"]) == (409, "IDEMPOTENCY_KEY_MISMATCH")


def test_a_wrong_file_count_is_a_field_error(web):
    _, flow = saved_after_a_run(web)

    response = replay(web, flow, files(web)[:1])

    assert response.status_code == 422
    assert response.json()["errors"][0]["path"] == "body.file_ids"


def test_a_missing_version_or_a_deleted_workflow_is_404(web):
    _, flow = saved_after_a_run(web)

    assert replay(web, flow, files(web), version=2).status_code == 404
    web.delete(f"/api/v1/workspaces/{web.ws}/workflows/{flow['id']}")
    assert replay(web, flow, files(web)).status_code == 404


def test_a_replay_names_its_workflow_version_and_no_draft(web):
    _, flow = saved_after_a_run(web)

    run = replay(web, flow, files(web)).json()

    assert run["draft_id"] is None
    workflow = run["definition"]
    assert (workflow["workflow_id"], workflow["workflow_version"]) == (flow["id"], 1)
