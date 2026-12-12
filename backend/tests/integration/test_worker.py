"""P8.2 and P8.3 the job worker: one node per job, resumable after a crash (T8.6)."""

import contextlib
import json
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from web import signed_in, upload

from app import worker
from app.api.v1.run_models import RunEvents
from app.db import models as m
from app.db.jobs import claim
from app.observability import JsonFormatter
from app.worker import LEASE, work_once

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\nO-103,300\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}, {"order_id": "O-102", "amount": 190},
                       {"order_id": "O-104", "amount": 50}]).encode()  # fmt: skip


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def approved_run(web):
    ids = [upload(web, "orders.csv", ORDERS)["id"], upload(web, "payments.json", PAYMENTS)["id"]]
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    draft = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body).json()
    run = web.post(f"/api/v1/workspaces/{web.ws}/runs", json={"draft_id": draft["id"]},
                   headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip
    key = {"Idempotency-Key": str(uuid4())}
    web.post(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/approve",
             json={"plan_hash": run["plan_hash"]}, headers=key)  # fmt: skip
    return run


def drain(web, clock=lambda: datetime.now(UTC)) -> int:
    count = 0
    while work_once(web.app.state.sessions, web.app.state.storage, clock):
        count += 1
    return count


def get(web, run, path=""):
    return web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}{path}").json()


def test_each_node_is_its_own_job_and_the_run_succeeds(web):
    run = approved_run(web)

    jobs = drain(web)

    done = get(web, run)
    assert done["state"] == "SUCCEEDED" and done["finished_at"] is not None
    assert sorted(n["node_id"] for n in done["nodes"]) == ["compare", "left", "report", "right"]
    assert jobs == len(done["nodes"]) + 1  # one per node, then the one that ends the run


def test_the_events_trace_the_run(web):
    run = approved_run(web)
    drain(web)

    events = get(web, run, "/events")["events"]

    assert [(e["type"], e["node_id"] or e["payload"].get("state")) for e in events] == [
        ("state_changed", "AWAITING_APPROVAL"), ("state_changed", "QUEUED"),
        ("state_changed", "RUNNING"), ("node_finished", "left"), ("node_finished", "right"),
        ("node_finished", "compare"), ("node_finished", "report"),
        ("state_changed", "SUCCEEDED"),
    ]  # fmt: skip
    parsed = RunEvents.model_validate(get(web, run, "/events")).events
    assert [e.seq for e in parsed] == list(range(1, len(events) + 1))
    assert {type(e.payload).__name__ for e in parsed} == {
        "StateChangedPayload", "NodeFinishedPayload",
    }  # fmt: skip


def test_a_job_whose_worker_died_is_done_by_another_after_the_lease(web):
    run = approved_run(web)
    start = datetime.now(UTC)
    claim(web.app.state.sessions, start, LEASE)  # this worker dies before running the step

    assert drain(web, clock=lambda: start) == 0  # the job is still leased
    drain(web, clock=lambda: start + LEASE * 2)

    assert get(web, run)["state"] == "SUCCEEDED"


def node_events(web, run) -> list[str]:
    events = get(web, run, "/events")["events"]
    return [e["node_id"] for e in events if e["type"] == "node_finished"]


def test_a_db_failure_mid_step_leaves_the_job_for_the_next_worker(web, monkeypatch):
    """T17.6: the database drops between recording a node and its event. The job stays leased,
    the next worker finishes the run, and every node has its event once."""
    run = approved_run(web)
    start = datetime.now(UTC)
    real, failed = worker.emit, []

    def flaky(session, run_id, kind, at, **payload):
        if kind == "node_finished" and not failed:
            failed.append(payload["node_id"])
            raise OperationalError("INSERT INTO run_events", {}, Exception("server closed"))
        return real(session, run_id, kind, at, **payload)

    monkeypatch.setattr(worker, "emit", flaky)
    with pytest.raises(OperationalError):
        drain(web, clock=lambda: start)
    drain(web, clock=lambda: start + LEASE * 2)

    assert get(web, run)["state"] == "SUCCEEDED"
    assert sorted(node_events(web, run)) == ["compare", "left", "report", "right"]


def test_a_storage_timeout_leaves_the_job_for_the_next_worker(web, monkeypatch):
    """T17.6: storage times out while a step reads the inputs; the next worker succeeds."""
    run = approved_run(web)
    start = datetime.now(UTC)
    storage = web.app.state.storage
    real = storage.open
    monkeypatch.setattr(storage, "open", lambda key: (_ for _ in ()).throw(TimeoutError()))

    with pytest.raises(TimeoutError):
        drain(web, clock=lambda: start)
    monkeypatch.setattr(storage, "open", real)
    drain(web, clock=lambda: start + LEASE * 2)

    assert get(web, run)["state"] == "SUCCEEDED"


def test_storage_that_stays_down_fails_the_run_at_its_time_limit(web, monkeypatch):
    """T17.6: nothing stays RUNNING while storage is down; the time limit ends the run."""
    run = approved_run(web)
    start = datetime.now(UTC)
    assert work_once(web.app.state.sessions, web.app.state.storage, lambda: start)  # inputs read
    monkeypatch.setattr(web.app.state.storage, "open",
                        lambda key: (_ for _ in ()).throw(TimeoutError()))  # fmt: skip
    limit = run["definition"]["resource_policy"]["run_timeout_seconds"]

    at = start
    while at - start <= timedelta(seconds=limit):
        at += LEASE + timedelta(seconds=1)  # a lease is free only once it has ended
        with contextlib.suppress(TimeoutError):
            drain(web, clock=lambda at=at: at)

    assert get(web, run)["state"] == "FAILED"
    with web.app.state.sessions() as session:
        issues = session.get(m.Run, UUID(run["id"])).issues
    assert [i["code"] for i in issues] == ["RUN_TIMEOUT"]


def crash(web, times: int, start: datetime) -> datetime:
    """`times` workers claim the step in turn and die; the time after the last lease ends."""
    for i in range(times):
        claim(web.app.state.sessions, start + (LEASE + timedelta(seconds=1)) * i, LEASE)
    return start + (LEASE + timedelta(seconds=1)) * times


def test_a_step_that_crashed_three_times_fails_the_run(web):
    """S-13 memory guard, T17.6: a step that keeps killing its worker (for example by running
    out of memory) is claimed a 4th time only to fail the run, instead of being retried forever."""
    run = approved_run(web)
    after = crash(web, 3, datetime.now(UTC))

    drain(web, clock=lambda: after)

    failed = get(web, run)
    assert failed["state"] == "FAILED"
    assert [(i["code"], i["path"], i["params"]) for i in failed["failure_issues"]] == [
        ("RUN_CRASHED", "", {"attempts": 3})
    ]


def test_a_step_that_crashed_twice_is_still_tried_a_third_time(web):
    run = approved_run(web)
    after = crash(web, 2, datetime.now(UTC))

    drain(web, clock=lambda: after)

    done = get(web, run)
    assert done["state"] == "SUCCEEDED"
    assert done["failure_issues"] == []


def test_a_run_cancelled_before_it_starts_is_cancelled_by_the_worker(web):
    run = approved_run(web)
    web.post(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/cancel")

    drain(web)

    assert get(web, run)["state"] == "CANCELLED"
    assert get(web, run)["nodes"] == []


def test_the_inputs_are_stored_once_for_the_whole_run(web):
    run = approved_run(web)
    drain(web)

    with web.app.state.sessions() as session:
        inputs = session.scalars(select(m.Artifact).where(
            m.Artifact.run_id == UUID(run["id"]), m.Artifact.node_id.is_(None))).all()  # fmt: skip
    assert sorted(a.source["file"] for a in inputs) == ["orders.csv", "payments.json"]


def test_a_run_past_its_time_limit_fails_instead_of_running_on(web):
    """S-13, T17.6: a node that outlives every function is claimed again and again; once the run
    is past `run_timeout_seconds` the next step fails it, so nothing stays RUNNING."""
    run = approved_run(web)
    start = datetime.now(UTC)
    assert work_once(web.app.state.sessions, web.app.state.storage, lambda: start)
    limit = run["definition"]["resource_policy"]["run_timeout_seconds"]

    drain(web, clock=lambda: start + timedelta(seconds=limit + 1))

    failed = get(web, run)
    assert failed["state"] == "FAILED"
    assert [(i["code"], i["params"]) for i in failed["failure_issues"]] == [
        ("RUN_TIMEOUT", {"seconds": limit})
    ]


def finished(caplog) -> list:
    return [r for r in caplog.records if r.name == "app.worker" and r.message == "run finished"]


def test_a_finished_run_writes_one_log_line_for_the_alerts(web, caplog):
    """P19.5: the failed-run alert counts these lines by `state` (5xx: the access log)."""
    caplog.set_level("INFO", logger="app.worker")
    run = approved_run(web)

    drain(web)

    [line] = finished(caplog)
    assert line.levelname == "INFO"
    assert (line.run_id, line.workspace_id, line.state, line.issues) == (
        run["id"],
        web.ws,
        "SUCCEEDED",
        [],
    )
    assert line.seconds >= 0


def test_a_failed_run_logs_a_warning_with_its_issue_codes(web, caplog):
    caplog.set_level("INFO", logger="app.worker")
    approved_run(web)
    after = crash(web, 3, datetime.now(UTC))

    drain(web, clock=lambda: after)

    [line] = finished(caplog)
    logged = json.loads(JsonFormatter().format(line))
    assert (logged["level"], logged["state"], logged["issues"]) == (
        "WARNING",
        "FAILED",
        ["RUN_CRASHED"],
    )
