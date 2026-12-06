"""P13.3: a column mapping makes a new version, whose run needs a new approval (T13.1, T13.3)."""

import json
from uuid import uuid4

import pytest
from sqlalchemy import select
from web import signed_in, upload

from app.auth import limits
from app.db import models as m
from app.db.engine import make_engine, make_sessions
from app.worker import work_once

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
RENAMED = b"Order ID,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()
FIX = {"left_file": {"order_id": "Order ID"}}


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    client.db_url = db_url
    return client


def files(web, orders=ORDERS):
    return [upload(web, "orders.csv", orders)["id"], upload(web, "payments.json", PAYMENTS)["id"]]


def flows(web, path=""):
    return f"/api/v1/workspaces/{web.ws}/workflows{path}"


def saved(web):
    body = {"file_ids": files(web), "planner": "template", "template_id": "reconcile"}
    draft = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()
    return web.post(flows(web), json={"name": "Reconcile", "draft_id": draft["id"]}).json()


def map_columns(web, flow, mapping=FIX, base=1):
    return web.post(flows(web, f"/{flow['id']}/versions"),
                    json={"base_version": base, "mapping": mapping})  # fmt: skip


def replay(web, flow, version, file_ids):
    body = {"workflow_id": flow["id"], "version": version, "file_ids": file_ids}
    return web.post(f"/api/v1/workspaces/{web.ws}/runs", json=body,
                    headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip


def test_a_mapping_makes_version_2_and_leaves_version_1_alone(web):
    flow = saved(web)
    v1 = web.get(flows(web, f"/{flow['id']}/versions/1")).json()

    response = map_columns(web, flow)

    assert response.status_code == 201
    v2 = response.json()
    assert (v2["version"], v2["definition"]["workflow_version"]) == (2, 2)
    assert v2["plan_hash"] != v1["plan_hash"]
    assert v2["definition"]["inputs"][0]["columns"] == ["Order ID", "amount"]
    assert web.get(flows(web, f"/{flow['id']}/versions/1")).json() == v1
    assert web.get(flows(web, f"/{flow['id']}")).json()["latest_version"] == 2
    with make_sessions(make_engine(web.db_url))() as session:
        actions = [e.action for e in session.scalars(select(m.AuditEvent))]
    assert "workflow.version_created" in actions


def test_drift_is_fixed_by_a_mapping_and_the_new_version_runs(web):
    flow = saved(web)
    renamed = files(web, orders=RENAMED)
    assert replay(web, flow, 1, renamed)["state"] == "NEEDS_REVIEW"
    check = web.post(flows(web, f"/{flow['id']}/replay-check"), json={"file_ids": renamed}).json()
    offered = {s["expected"]: s["found"] for s in check["drift"][0]["suggestions"]}

    v2 = map_columns(web, flow, {"left_file": offered}).json()
    run = replay(web, flow, 2, renamed)

    assert (run["state"], run["plan_hash"]) == ("AWAITING_APPROVAL", v2["plan_hash"])
    web.post(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/approve", json={
        "plan_hash": run["plan_hash"]}, headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    while work_once(web.app.state.sessions, web.app.state.storage):
        pass
    done = web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}").json()
    assert done["state"] == "SUCCEEDED"


def test_a_stale_base_version_is_409(web):
    flow = saved(web)
    map_columns(web, flow)

    response = map_columns(web, flow, {"left_file": {"Order ID": "OrderID"}}, base=1)

    assert (response.status_code, response.json()["code"]) == (409, "BASE_VERSION_STALE")


@pytest.mark.parametrize(("mapping", "path"), [
    ({"nope": {"order_id": "x"}}, "body.mapping.nope"),
    ({"left_file": {"nope": "x"}}, "body.mapping.left_file.nope"),
    ({}, "body.mapping"),
    ({"left_file": {}}, "body.mapping.left_file"),
    ({"left_file": {"order_id": "x", "amount": "x"}}, "body.mapping.left_file.amount"),
])  # fmt: skip
def test_a_mapping_that_cannot_apply_is_a_field_error(web, mapping, path):
    flow = saved(web)

    response = map_columns(web, flow, mapping)

    assert response.status_code == 422
    assert [(e["path"], e["code"]) for e in response.json()["errors"]] == [(path, "INVALID")]


def test_a_deleted_workflow_is_404(web):
    flow = saved(web)
    web.delete(flows(web, f"/{flow['id']}"))

    assert map_columns(web, flow).status_code == 404


def test_a_mapping_spends_the_drafts_limit(web):
    flow = saved(web)
    user = web.get("/api/v1/auth/me").json()["id"]
    with web.app.state.sessions.begin() as session:
        for _ in range(limits.DRAFTS.limit - 2):  # the draft and the save used two
            limits.hit(session, limits.DRAFTS, user, web.app.state.clock())

    response = map_columns(web, flow)

    assert (response.status_code, response.json()["code"]) == (429, "RATE_LIMITED")
