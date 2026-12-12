"""P13.1 saved workflows: save a draft as version 1, list, get, get a version, delete (T13.1)."""

import json
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from web import draft_etag, signed_in, upload

from app.api.v1 import workflows
from app.auth import limits
from app.core.plan_hash import plan_hash
from app.core.workflow import WorkflowDefinition
from app.db import models as m
from app.db.engine import make_engine, make_sessions

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    client.db_url = db_url
    return client


def make_draft(web):
    ids = [upload(web, "orders.csv", ORDERS)["id"], upload(web, "payments.json", PAYMENTS)["id"]]
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    return web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()


def flows(web, path=""):
    return f"/api/v1/workspaces/{web.ws}/workflows{path}"


def save(web, name="Monthly reconciliation", draft=None):
    return web.post(flows(web), json={"name": name, "draft_id": (draft or make_draft(web))["id"]})


def audit_actions(web):
    with make_sessions(make_engine(web.db_url))() as session:
        return [e.action for e in session.scalars(select(m.AuditEvent))]


def test_saving_a_valid_draft_makes_version_1(web):
    draft = make_draft(web)

    response = save(web, draft=draft)

    assert response.status_code == 201
    flow = response.json()
    assert (flow["name"], flow["latest_version"]) == ("Monthly reconciliation", 1)
    me = web.get("/api/v1/auth/me").json()["id"]
    assert flow["created_by"] == me
    version = web.get(flows(web, f"/{flow['id']}/versions/1")).json()
    definition = version["definition"]
    assert (definition["workflow_id"], definition["workflow_version"]) == (flow["id"], 1)
    assert definition["nodes"] == draft["definition"]["nodes"]
    assert version["plan_hash"] == plan_hash(WorkflowDefinition.model_validate(definition))
    assert version["plan_hash"] != draft["plan_hash"]
    assert "workflow.created" in audit_actions(web)


def test_the_detail_lists_the_versions(web):
    flow = save(web).json()

    detail = web.get(flows(web, f"/{flow['id']}")).json()

    version = web.get(flows(web, f"/{flow['id']}/versions/1")).json()
    assert detail["id"] == flow["id"]
    assert [(v["version"], v["plan_hash"]) for v in detail["versions"]] == [
        (1, version["plan_hash"])
    ]


def test_editing_the_draft_later_leaves_version_1_unchanged(web):
    draft = make_draft(web)
    flow = save(web, draft=draft).json()
    before = web.get(flows(web, f"/{flow['id']}/versions/1")).json()
    edited = draft["definition"]
    next(n for n in edited["nodes"] if n["id"] == "compare")["params"]["key"] = "amount"

    web.patch(f"/api/v1/workspaces/{web.ws}/drafts/{draft['id']}", json={"definition": edited},
              headers={"If-Match": draft_etag(web, draft)})  # fmt: skip

    assert web.get(flows(web, f"/{flow['id']}/versions/1")).json() == before


def test_an_invalid_draft_is_refused_with_its_issues(web):
    draft = make_draft(web)
    definition = draft["definition"]
    next(n for n in definition["nodes"] if n["id"] == "compare")["params"] = {}
    web.patch(f"/api/v1/workspaces/{web.ws}/drafts/{draft['id']}", json={"definition": definition},
              headers={"If-Match": draft_etag(web, draft)})  # fmt: skip

    response = save(web, draft=draft)

    assert (response.status_code, response.json()["code"]) == (422, "DRAFT_INVALID")
    assert response.json()["errors"]


def test_an_unknown_draft_is_404(web):
    response = web.post(flows(web), json={"name": "x", "draft_id": str(uuid4())})

    assert response.status_code == 404


def test_a_missing_version_is_404(web):
    flow = save(web).json()

    assert web.get(flows(web, f"/{flow['id']}/versions/2")).status_code == 404


def test_the_list_is_newest_first_with_a_name_search_and_pages(web):
    draft = make_draft(web)
    names = ["Bank March", "Payroll", "bank April"]
    for name in names:
        save(web, name, draft)

    everything = web.get(flows(web)).json()
    found = web.get(flows(web), params={"q": "BANK"}).json()
    first = web.get(flows(web), params={"limit": 2}).json()
    rest = web.get(flows(web), params={"limit": 2, "cursor": first["next_cursor"]}).json()

    assert [f["name"] for f in everything["items"]] == names[::-1]
    assert [f["name"] for f in found["items"]] == ["bank April", "Bank March"]
    assert [f["name"] for f in first["items"] + rest["items"]] == names[::-1]
    assert rest["next_cursor"] is None


def test_a_deleted_workflow_is_gone_everywhere(web):
    flow = save(web).json()

    response = web.delete(flows(web, f"/{flow['id']}"))

    assert response.status_code == 204
    assert web.get(flows(web, f"/{flow['id']}")).status_code == 404
    assert web.get(flows(web, f"/{flow['id']}/versions/1")).status_code == 404
    assert web.delete(flows(web, f"/{flow['id']}")).status_code == 404
    assert web.get(flows(web)).json()["items"] == []
    assert "workflow.deleted" in audit_actions(web)


def test_another_workspace_sees_nothing(web, tmp_path):
    flow = save(web).json()
    other = signed_in(web.db_url, tmp_path, email="other@example.com")

    assert other.get(f"/api/v1/workspaces/{other.ws}/workflows/{flow['id']}").status_code == 404
    assert other.get(f"/api/v1/workspaces/{other.ws}/workflows").json()["items"] == []


def test_a_name_search_takes_percent_and_underscore_literally(web):
    draft = make_draft(web)
    for name in ("100% match", "1000 rows", "a_b", "axb"):
        save(web, name, draft)

    percent = web.get(flows(web), params={"q": "0%"}).json()["items"]
    underscore = web.get(flows(web), params={"q": "_"}).json()["items"]

    assert [f["name"] for f in percent] == ["100% match"]
    assert [f["name"] for f in underscore] == ["a_b"]


def test_saving_spends_the_drafts_limit(web):
    draft = make_draft(web)
    user = web.get("/api/v1/auth/me").json()["id"]
    with web.app.state.sessions.begin() as session:
        for _ in range(limits.DRAFTS.limit - 1):  # the draft above used one
            limits.hit(session, limits.DRAFTS, user, web.app.state.clock())

    response = save(web, draft=draft)

    assert (response.status_code, response.json()["code"]) == (429, "RATE_LIMITED")


def test_a_retried_save_with_the_same_key_makes_one_workflow(web):
    draft, key = make_draft(web), {"Idempotency-Key": str(uuid4())}
    body = {"name": "Monthly", "draft_id": draft["id"]}

    first = web.post(flows(web), json=body, headers=key)
    again = web.post(flows(web), json=body, headers=key)
    other = web.post(flows(web), json=body | {"name": "Other"}, headers=key)

    assert (first.status_code, again.status_code) == (201, 201)
    assert again.json()["id"] == first.json()["id"]
    assert web.get(flows(web)).json()["items"] == [first.json()]
    assert (other.status_code, other.json()["code"]) == (409, "IDEMPOTENCY_KEY_MISMATCH")


def test_a_save_without_a_key_still_works(web):
    assert save(web).status_code == 201


def test_a_failed_save_without_a_key_is_not_answered_with_another_workflow(web, monkeypatch):
    draft = make_draft(web)
    save(web, name="Monthly", draft=draft)

    def lost(*args):
        raise IntegrityError("insert", {}, Exception("draft deleted meanwhile"))

    monkeypatch.setattr(workflows, "_save", lost)
    with pytest.raises(IntegrityError):
        save(web, name="Monthly", draft=draft)
