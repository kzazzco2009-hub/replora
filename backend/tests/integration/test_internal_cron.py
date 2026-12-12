"""P19.3: Vercel's cron calls `GET /api/internal/cron/housekeep` with `Authorization: Bearer
<CRON_SECRET>`. It runs the scheduled jobs (retention, expired runs) and, as the D9 safety net,
restarts a node chain that stopped."""

import json
from datetime import timedelta
from pathlib import Path

import pytest
from pydantic import SecretStr
from test_internal_worker import approved_six_node_run
from web import signed_in, upload

from app.api import internal

CRON = "/api/internal/cron/housekeep"
STEP = "/api/internal/worker/step"
BEARER = {"Authorization": "Bearer c0ron"}


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    secrets = {"cron_secret": SecretStr("c0ron"), "worker_secret": SecretStr("s3cret")}
    client.app.state.settings = client.app.state.settings.model_copy(update=secrets)
    return client


@pytest.mark.parametrize("auth", [None, "Bearer wrong", "c0ron", "Basic c0ron"])
def test_the_cron_hides_without_the_secret(web, auth):
    headers = {} if auth is None else {"Authorization": auth}
    assert web.get(CRON, headers=headers).status_code == 404


def test_without_a_configured_secret_the_cron_is_off(db_url, tmp_path):
    assert signed_in(db_url, tmp_path).get(CRON, headers=BEARER).status_code == 404


def test_the_cron_runs_the_scheduled_jobs(web):
    upload(web, "old.csv", b"order_id,amount\nO-1,10\n")
    later = web.app.state.clock() + timedelta(days=31)
    web.app.state.clock = lambda: later

    answer = web.get(CRON, headers=BEARER)

    assert answer.status_code == 200
    assert answer.json()["housekeeping"]["purged_files"] == 1


def test_the_cron_kicks_the_chain_in_its_own_request(web, monkeypatch):
    """The step runs no node here: a node in the cron's own 60 s could outlast it."""
    kicked = []
    monkeypatch.setattr(internal, "next_step", kicked.append)
    approved_six_node_run(web)

    web.get(CRON, headers=BEARER)

    assert kicked == ["s3cret"]
    steps = 0
    while web.post(STEP, headers={"X-Worker-Secret": "s3cret"}).json()["worked"]:
        steps += 1
    assert steps == 7  # all of them still due: one per node, then the one that ends the run


def test_vercel_calls_this_route_daily():
    """Hobby allows one run a day; per-minute kicks need Vercel Pro (D9)."""
    config = json.loads((Path(__file__).parents[2] / "vercel.json").read_text())

    assert config["crons"] == [{"path": CRON, "schedule": "0 3 * * *"}]


def test_without_a_worker_secret_the_cron_kicks_nothing(web, monkeypatch):
    monkeypatch.setattr(internal, "next_step", lambda secret: pytest.fail("kicked"))
    settings = web.app.state.settings
    web.app.state.settings = settings.model_copy(update={"worker_secret": None})

    assert web.get(CRON, headers=BEARER).status_code == 200
