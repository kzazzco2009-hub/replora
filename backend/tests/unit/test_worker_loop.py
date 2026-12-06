"""T17.6: the local worker process survives an error in one pass (a DB restart, a storage
timeout). The job stays leased and is retried after the lease (`test_worker.py`)."""

import logging
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.exc import OperationalError

from app import worker


@pytest.fixture
def calls(monkeypatch):
    calls = []
    monkeypatch.setattr(worker.time, "sleep", lambda seconds: calls.append(("sleep", seconds)))
    return calls


def down(*args, **kwargs):
    raise OperationalError("SELECT 1", {}, Exception("server closed the connection"))


def test_a_failed_pass_is_logged_and_the_worker_goes_on(monkeypatch, calls, caplog):
    monkeypatch.setattr(worker, "work_once", down)
    due = datetime.now(UTC) + timedelta(hours=1)

    with caplog.at_level(logging.ERROR, logger="app.worker"):
        assert worker.tick(None, None, None, due) == due

    assert calls == [("sleep", 1)]
    assert "retried after the lease" in caplog.text


def test_failed_housekeeping_still_moves_on_and_works_a_job(monkeypatch, calls):
    monkeypatch.setattr(worker, "housekeep", down)
    monkeypatch.setattr(worker, "work_once", lambda *a: calls.append("work") or True)
    due = datetime.now(UTC) - timedelta(seconds=1)

    later = worker.tick(None, None, None, due)

    assert later > datetime.now(UTC)  # not retried on every pass
    assert calls == ["work"]


def test_an_idle_pass_sleeps(monkeypatch, calls):
    monkeypatch.setattr(worker, "work_once", lambda *a: False)

    worker.tick(None, None, None, datetime.now(UTC) + timedelta(hours=1))

    assert calls == [("sleep", 1)]
