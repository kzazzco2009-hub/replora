"""S‑53 per-user rate limits on the expensive endpoints: drafts and runs (429 `RATE_LIMITED`)."""

import json
from datetime import timedelta
from uuid import uuid4

import pytest
from web import PASSWORD, signed_in, upload

from app.auth import limits

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    client.user_id = client.get("/api/v1/auth/me").json()["id"]
    client.file_ids = [upload(client, "orders.csv", ORDERS)["id"],
                       upload(client, "payments.json", PAYMENTS)["id"]]  # fmt: skip
    return client


def create_draft(web):
    body = {"file_ids": web.file_ids, "planner": "template", "template_id": "reconcile"}
    return web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body)


def start_run(web):
    """A fresh draft is made first, so a run test also spends one draft."""
    draft = web.draft if hasattr(web, "draft") else create_draft(web).json()
    web.draft = draft
    return web.post(f"/api/v1/workspaces/{web.ws}/runs", json={"draft_id": draft["id"]},
                    headers={"Idempotency-Key": str(uuid4())})  # fmt: skip


ENDPOINTS = [(limits.DRAFTS, create_draft), (limits.RUNS, start_run)]


def use_up(web, rule, subject=None):
    with web.app.state.sessions.begin() as session:
        for _ in range(rule.limit):
            limits.hit(session, rule, subject or web.user_id, web.app.state.clock())


def used(web, rule):
    with web.app.state.sessions() as session:
        return limits.used(session, rule, web.user_id, web.app.state.clock())


def test_the_limits_are_thirty_an_hour():
    assert (limits.DRAFTS.limit, limits.DRAFTS.window) == (30, timedelta(hours=1))
    assert (limits.RUNS.limit, limits.RUNS.window) == (30, timedelta(hours=1))


@pytest.mark.parametrize(("rule", "call"), ENDPOINTS)
def test_each_request_is_counted_for_its_user(web, rule, call):
    assert call(web).status_code == 201

    assert used(web, rule) == 1


@pytest.mark.parametrize(("rule", "call"), ENDPOINTS)
def test_a_used_up_window_is_429_with_retry_after(web, rule, call):
    if rule is limits.RUNS:
        start_run(web)
    use_up(web, rule)

    response = call(web)

    assert response.status_code == 429
    assert response.json()["code"] == "RATE_LIMITED"
    assert 1 <= int(response.headers["Retry-After"]) <= 3600


@pytest.mark.parametrize(("rule", "call"), ENDPOINTS)
def test_another_users_window_does_not_count(web, rule, call):
    use_up(web, rule, subject=str(uuid4()))

    assert call(web).status_code == 201


@pytest.mark.parametrize(("rule", "call"), ENDPOINTS)
def test_the_next_window_starts_fresh(web, rule, call):
    if rule is limits.RUNS:
        start_run(web)
    use_up(web, rule)
    later = web.app.state.clock() + timedelta(hours=1)
    web.app.state.clock = lambda: later
    web.post("/api/v1/auth/login", json={"email": "s@example.com", "password": PASSWORD})

    assert call(web).status_code == 201


def test_a_request_that_fails_validation_is_not_counted(web):
    body = {"file_ids": [], "planner": "template", "template_id": "reconcile"}

    assert web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).status_code == 422
    assert used(web, limits.DRAFTS) == 0


def test_an_unknown_template_is_not_counted(web):
    body = {"file_ids": web.file_ids, "planner": "template", "template_id": "nope"}

    assert web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).status_code == 422
    assert used(web, limits.DRAFTS) == 0


def test_an_idempotent_replay_is_not_counted(web):
    draft = create_draft(web).json()
    url, key = f"/api/v1/workspaces/{web.ws}/runs", str(uuid4())
    for _ in range(2):
        response = web.post(url, json={"draft_id": draft["id"]}, headers={"Idempotency-Key": key})
        assert response.status_code == 201

    assert used(web, limits.RUNS) == 1
