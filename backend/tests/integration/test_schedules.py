"""Scheduled runs (operations v2, docs/ops_schedules_design.md)."""

import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from sqlalchemy import select
from test_replay_runs_api import saved_after_a_run
from web import ORDERS, PAYMENTS, signed_in, upload

from app.config import REPO_ROOT
from app.db import models as m
from app.housekeeping import housekeep
from app.schedules import RUN_HOUR, matches, next_run
from app.worker import work_once

EVERY_DAY = [1, 2, 3, 4, 5, 6, 7]
PATTERNS = ["orders*.csv", "payments*.json"]


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    _, client.flow = saved_after_a_run(client)
    client.flow = web_flow(client)
    client.app.state.mailer.sent.clear()
    return client


def web_flow(web) -> dict:
    return web.get(f"/api/v1/workspaces/{web.ws}/workflows/{web.flow['id']}").json()


def path(web) -> str:
    return f"/api/v1/workspaces/{web.ws}/workflows/{web.flow['id']}/schedule"


def body(web, **changes) -> dict:
    plan = web.flow["versions"][-1]["plan_hash"]
    return {"plan_hash": plan, "days": EVERY_DAY, "patterns": PATTERNS} | changes


def save(web, **changes) -> dict:
    response = web.put(path(web), json=body(web, **changes))
    assert response.status_code == 200, response.text
    return response.json()


def new_files(web, orders: bytes = ORDERS) -> list[str]:
    return [upload(web, "Orders week 2.csv", orders)["id"],
            upload(web, "payments week 2.json", PAYMENTS)["id"]]  # fmt: skip


def sweep(web, days: float = 1) -> int:
    state = web.app.state
    at = datetime.now(UTC) + timedelta(days=days)
    counts = housekeep(state.sessions, state.storage, state.settings, state.mailer, at)
    return counts["scheduled_runs"]


def runs(web) -> list[dict]:
    return web.get(f"/api/v1/workspaces/{web.ws}/runs").json()["items"]


def rows(web, query) -> list:
    with web.app.state.sessions() as session:
        return list(session.scalars(query))


def test_the_next_run_is_the_first_chosen_day_at_the_cron_hour():
    friday = datetime(2026, 12, 25, 10, tzinfo=UTC)
    assert next_run([1], friday) == datetime(2026, 12, 28, RUN_HOUR, tzinfo=UTC)
    assert next_run([5], friday) == datetime(2027, 1, 1, RUN_HOUR, tzinfo=UTC)
    assert next_run([5], friday.replace(hour=1)) == friday.replace(hour=RUN_HOUR)
    assert next_run(EVERY_DAY, friday.replace(hour=RUN_HOUR)).day == 26


def test_the_hour_is_the_one_of_the_production_cron():
    config = json.loads((REPO_ROOT / "backend" / "vercel.json").read_text(encoding="utf-8"))
    assert config["crons"][0]["schedule"] == f"0 {RUN_HOUR} * * *"


@pytest.mark.parametrize(("name", "pattern", "found"), [
    ("Orders 12.CSV", "orders*.csv", True), ("orders.csv", "orders?.csv", False),
    ("report[1].csv", "report[1].csv", True), ("report1.csv", "report[1].csv", False),
    ("طلبات ديسمبر.xlsx", "طلبات*.xlsx", True), ("cafe\u0301.csv", "caf\u00e9.csv", True),
])  # fmt: skip
def test_a_name_pattern(name, pattern, found):
    assert matches(name, pattern) is found


def test_a_saved_schedule_shows_on_the_workflow_until_it_is_deleted(web):
    saved = save(web, days=[3, 1, 3])
    assert saved["days"] == [1, 3]
    assert (saved["last_outcome"], saved["last_run_id"]) == (None, None)
    assert web_flow(web)["schedule"] == saved

    assert web.delete(path(web)).status_code == 204
    assert web_flow(web)["schedule"] is None
    assert web.delete(path(web)).status_code == 404
    actions = rows(web, select(m.AuditEvent.action).where(m.AuditEvent.action.like("%scheduled")))
    assert sorted(actions) == ["workflow.scheduled", "workflow.unscheduled"]


@pytest.mark.parametrize(("changes", "status"), [
    ({"plan_hash": "0" * 64}, 409), ({"patterns": ["one.csv"]}, 422), ({"days": []}, 422),
    ({"days": [8]}, 422), ({"patterns": ["", "x"]}, 422),
])  # fmt: skip
def test_a_wrong_schedule_is_refused(web, changes, status):
    assert web.put(path(web), json=body(web, **changes)).status_code == status
    assert web_flow(web)["schedule"] is None


def test_new_files_run_by_themselves_with_the_saved_approval(web):
    save(web)
    ids = new_files(web)

    assert sweep(web) == 1

    schedule = web_flow(web)["schedule"]
    assert schedule["last_outcome"] == "started"
    tomorrow = datetime.now(UTC) + timedelta(days=1)
    while work_once(web.app.state.sessions, web.app.state.storage, lambda: tomorrow):
        pass
    run = web.get(f"/api/v1/workspaces/{web.ws}/runs/{schedule['last_run_id']}").json()
    assert run["state"] == "SUCCEEDED"
    assert (run["plan_hash"], run["approved_by"]) == (schedule["plan_hash"],
                                                      schedule["approved_by"])  # fmt: skip
    row = rows(web, select(m.Run).where(m.Run.id == UUID(run["id"])))[0]
    assert row.file_ids == ids
    audited = select(m.AuditEvent).where(m.AuditEvent.target_id == run["id"])
    assert {(e.action, e.detail) for e in rows(web, audited)} == {
        ("run.created", "schedule"), ("run.approved", "schedule")}  # fmt: skip
    assert web.app.state.mailer.sent == []


def test_it_runs_once_a_day_and_never_twice_on_the_same_files(web):
    save(web)
    new_files(web)
    before = len(runs(web))
    assert [sweep(web), sweep(web)] == [1, 0]
    assert sweep(web, days=2) == 0
    assert web_flow(web)["schedule"]["last_outcome"] == "no_file"
    assert len(runs(web)) == before + 1


def test_without_a_new_file_the_day_is_skipped_with_an_email(web):
    save(web)  # the first run's files were there before the schedule
    upload(web, "orders 2.csv", ORDERS)  # one of the two inputs is not enough

    assert sweep(web) == 0

    schedule = web_flow(web)["schedule"]
    assert (schedule["last_outcome"], schedule["last_run_id"]) == ("no_file", None)
    [email] = web.app.state.mailer.sent
    assert email.kind == "schedule_skipped"
    assert email.body.endswith(f"/en/workflows/{web.flow['id']}")
    upload(web, "payments 2.json", PAYMENTS)  # the waiting file still counts as new
    assert sweep(web, days=2) == 1


def test_changed_columns_wait_for_a_person(web):
    save(web)
    new_files(web, b"order_no,amount\nO-1,5\n")

    assert sweep(web) == 0

    schedule = web_flow(web)["schedule"]
    assert schedule["last_outcome"] == "needs_review"
    run = web.get(f"/api/v1/workspaces/{web.ws}/runs/{schedule['last_run_id']}").json()
    assert (run["state"], run["approved_by"]) == ("NEEDS_REVIEW", None)
    [email] = web.app.state.mailer.sent
    assert email.kind == "schedule_waiting"
    assert email.body.endswith(f"/en/runs/{run['id']}/review")


def test_a_newer_version_waits_for_approval(web):
    save(web)
    flow = f"/api/v1/workspaces/{web.ws}/workflows/{web.flow['id']}"
    mapping = {"left_file": {"order_id": "order_no"}}
    made = web.post(f"{flow}/versions", json={"base_version": 1, "mapping": mapping})
    assert made.status_code == 201, made.text
    new_files(web, b"order_no,amount\nO-1,5\n")

    assert sweep(web) == 0

    schedule = web_flow(web)["schedule"]
    assert schedule["last_outcome"] == "needs_approval"
    run = web.get(f"/api/v1/workspaces/{web.ws}/runs/{schedule['last_run_id']}").json()
    assert (run["state"], run["approved_by"]) == ("AWAITING_APPROVAL", None)
    assert run["plan_hash"] == made.json()["plan_hash"]


def test_an_unreadable_file_skips_the_day(web):
    save(web)
    new_files(web, b"order_id,order_id\nO-1,5\n")
    assert sweep(web) == 0
    assert web_flow(web)["schedule"]["last_outcome"] == "unreadable_file"
    assert web.app.state.mailer.sent[0].kind == "schedule_skipped"


@pytest.mark.parametrize("change", ["viewer", "removed", "closed"])
def test_it_stops_when_the_approver_may_no_longer_approve(web, change):
    approver = UUID(save(web)["approved_by"])
    new_files(web)
    with web.app.state.sessions.begin() as session:
        member = select(m.Membership).where(m.Membership.user_id == approver)
        if change == "viewer":
            session.scalars(member).one().role = "viewer"
        elif change == "removed":
            session.delete(session.scalars(member).one())
        else:
            session.get(m.User, approver).deleted_at = datetime.now(UTC)

    assert sweep(web) == 0

    [row] = rows(web, select(m.Schedule))
    assert (row.last_outcome, row.next_run_at) == ("stopped", None)
    assert web.app.state.mailer.sent == []


def test_a_schedule_that_breaks_does_not_stop_the_others(web, monkeypatch):
    save(web)
    new_files(web)
    first = web.flow
    draft = {"file_ids": new_files(web), "planner": "template", "template_id": "reconcile"}
    made = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=draft).json()
    web.flow = web.post(f"/api/v1/workspaces/{web.ws}/workflows",
                        json={"name": "Second", "draft_id": made["id"]}).json()  # fmt: skip
    web.flow = web_flow(web)
    save(web)
    new_files(web)
    with web.app.state.sessions.begin() as session:
        broken = select(m.WorkflowVersion).where(m.WorkflowVersion.workflow_id == UUID(first["id"]))
        session.scalars(broken).one().definition = {}
    assert sweep(web) == 1


def test_deleting_the_workflow_deletes_its_schedule(web):
    save(web)
    web.delete(f"/api/v1/workspaces/{web.ws}/workflows/{web.flow['id']}")
    assert rows(web, select(m.Schedule)) == []


def test_the_audit_page_opens_once_a_workflow_is_saved(web):
    """Its actions were missing from the contract's list, so the page failed."""
    save(web)
    response = web.get(f"/api/v1/workspaces/{web.ws}/audit")
    assert response.status_code == 200
    assert {"workflow.created", "workflow.scheduled"} <= {
        e["action"] for e in response.json()["items"]
    }
