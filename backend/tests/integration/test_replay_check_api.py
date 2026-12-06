"""P13.2 replay-check: new files against the latest version's input columns, with suggestions."""

import json
from uuid import uuid4

import pytest
from web import signed_in, upload

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def files(web, orders=ORDERS, payments=PAYMENTS):
    return [upload(web, "orders.csv", orders)["id"], upload(web, "payments.json", payments)["id"]]


def saved(web):
    body = {"file_ids": files(web), "planner": "template", "template_id": "reconcile"}
    draft = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()
    flows = f"/api/v1/workspaces/{web.ws}/workflows"
    return web.post(flows, json={"name": "Reconcile", "draft_id": draft["id"]}).json()


def check(web, flow, file_ids):
    url = f"/api/v1/workspaces/{web.ws}/workflows/{flow['id']}/replay-check"
    return web.post(url, json={"file_ids": file_ids})


def test_files_with_the_same_columns_in_any_order_are_compatible(web):
    flow = saved(web)
    reordered = b"note,amount,order_id\nx,100,O-201\n"

    response = check(web, flow, files(web, orders=reordered))

    assert response.status_code == 200
    assert response.json() == {"compatible": True, "drift": []}


def test_a_renamed_column_is_drift_with_a_suggestion(web):
    flow = saved(web)
    renamed = b"Order ID,amount\nO-201,100\n"

    response = check(web, flow, files(web, orders=renamed))

    assert response.json() == {"compatible": False, "drift": [{
        "input": "left_file", "expected_columns": ["order_id", "amount"],
        "found_columns": ["Order ID", "amount"],
        "suggestions": [{"expected": "order_id", "found": "Order ID"}],
    }]}  # fmt: skip


def test_a_different_number_of_files_is_a_field_error(web):
    flow = saved(web)

    response = check(web, flow, files(web)[:1])

    assert response.status_code == 422
    error = response.json()["errors"][0]
    assert (error["path"], error["code"], error["params"]) == ("body.file_ids", "INVALID",
                                                                {"expected": 2})  # fmt: skip


def test_an_unknown_file_or_workflow_is_404(web):
    flow = saved(web)

    assert check(web, flow, [str(uuid4()), str(uuid4())]).status_code == 404
    assert check(web, {"id": str(uuid4())}, files(web)).status_code == 404


def test_a_deleted_workflow_is_404(web):
    flow = saved(web)
    web.delete(f"/api/v1/workspaces/{web.ws}/workflows/{flow['id']}")

    assert check(web, flow, files(web)).status_code == 404
