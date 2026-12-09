"""CR 2026-12-08: save the definition a run used (`WorkflowCreate.run_id`)."""

import json
from uuid import uuid4

import pytest
from web import draft_etag, signed_in, upload

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def make_draft(web):
    ids = [upload(web, "orders.csv", ORDERS)["id"], upload(web, "payments.json", PAYMENTS)["id"]]
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    return web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()


def start(web, draft):
    return web.post(f"/api/v1/workspaces/{web.ws}/runs", json={"draft_id": draft["id"]},
                    headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip


def save(web, body, key=None):
    headers = {"Idempotency-Key": key} if key else {}
    return web.post(f"/api/v1/workspaces/{web.ws}/workflows", json=body, headers=headers)


def compare_key(definition):
    return next(n for n in definition["nodes"] if n["id"] == "compare")["params"]["key"]


def test_saving_from_a_run_keeps_what_ran_after_the_draft_changed(web):
    draft = make_draft(web)
    run = start(web, draft)
    edited = draft["definition"]
    next(n for n in edited["nodes"] if n["id"] == "compare")["params"]["key"] = "amount"
    web.patch(f"/api/v1/workspaces/{web.ws}/drafts/{draft['id']}", json={"definition": edited},
              headers={"If-Match": draft_etag(web, draft)})  # fmt: skip

    flow = save(web, {"name": "As run", "draft_id": draft["id"], "run_id": run["id"]}).json()

    version = web.get(f"/api/v1/workspaces/{web.ws}/workflows/{flow['id']}/versions/1").json()
    assert compare_key(version["definition"]) == compare_key(run["definition"]) != "amount"


def test_a_run_of_another_draft_is_404(web):
    draft, other = make_draft(web), make_draft(web)
    run = start(web, other)

    response = save(web, {"name": "Mixed", "draft_id": draft["id"], "run_id": run["id"]})

    assert response.status_code == 404


def test_the_same_key_with_another_run_is_a_mismatch(web):
    draft, key = make_draft(web), str(uuid4())
    first, second = start(web, draft), start(web, draft)
    body = {"name": "Monthly", "draft_id": draft["id"]}

    assert save(web, body | {"run_id": first["id"]}, key).status_code == 201
    again = save(web, body | {"run_id": second["id"]}, key)

    assert (again.status_code, again.json()["code"]) == (409, "IDEMPOTENCY_KEY_MISMATCH")
