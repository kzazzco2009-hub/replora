"""P8.8: the serverless node chain. `POST /api/internal/worker/step` runs one node per request and
starts the next one; a 6-node run reaches SUCCEEDED this way (the flow the Vercel spike measures).
"""

import copy
from email.message import Message
from urllib.error import HTTPError, URLError
from uuid import uuid4

import pytest
from pydantic import SecretStr
from web import draft_etag, signed_in, upload

from app.api import internal

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = b'[{"order_id": "O-101", "amount": 100}, {"order_id": "O-103", "amount": 7}]'
SECRET = {"X-Worker-Secret": "s3cret"}
STEP = "/api/internal/worker/step"


@pytest.fixture
def web(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)
    settings = client.app.state.settings
    client.app.state.settings = settings.model_copy(update={"worker_secret": SecretStr("s3cret")})
    return client


def six_nodes(definition: dict) -> dict:
    """The reconcile plan plus `summary_json` and `bundle_zip`: the Phase 7 `results.zip` chain."""
    six = copy.deepcopy(definition)
    six["nodes"] += [
        {"id": "summary", "operation": {"id": "summary_json", "version": 1}, "params": {}},
        {"id": "bundle", "operation": {"id": "bundle_zip", "version": 1}, "params": {}},
    ]
    six["edges"] += [
        {"source": {"node_id": "compare", "port": "report"},
         "target": {"node_id": "summary", "port": "report"}},
        {"source": {"node_id": "report", "port": "file"},
         "target": {"node_id": "bundle", "port": "report"}},
        {"source": {"node_id": "summary", "port": "file"},
         "target": {"node_id": "bundle", "port": "summary"}},
    ]  # fmt: skip
    six["outputs"] = [{"name": "results", "artifact_type": "OutputFile",
                       "source": {"node_id": "bundle", "port": "file"}}]  # fmt: skip
    return six


def approved_six_node_run(web) -> dict:
    ws = f"/api/v1/workspaces/{web.ws}"
    ids = [upload(web, "orders.csv", ORDERS)["id"], upload(web, "payments.json", PAYMENTS)["id"]]
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    draft = web.post(f"{ws}/drafts", json=body).json()
    edit = {"definition": six_nodes(draft["definition"])}
    patched = web.patch(f"{ws}/drafts/{draft['id']}", json=edit,
                        headers={"If-Match": draft_etag(web, draft)})  # fmt: skip
    assert patched.status_code == 200, patched.text
    assert patched.json()["validation"]["valid"]
    run = web.post(f"{ws}/runs", json={"draft_id": draft["id"]},
                   headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip
    approved = web.post(f"{ws}/runs/{run['id']}/approve", json={"plan_hash": run["plan_hash"]},
                        headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    assert approved.status_code == 202, approved.text
    return run


def test_a_six_node_run_chains_to_succeeded_one_node_per_step(web):
    run = approved_six_node_run(web)

    steps = 0
    while web.post(STEP, headers=SECRET).json()["worked"]:
        steps += 1

    done = web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}").json()
    assert done["state"] == "SUCCEEDED"
    assert len(done["nodes"]) == 6
    assert steps == 7  # one per node, then the one that ends the run


@pytest.mark.parametrize("headers", [{}, {"X-Worker-Secret": "wrong"}])
def test_the_worker_routes_hide_without_the_secret(web, headers):
    assert web.post(STEP, headers=headers).status_code == 404
    assert web.get("/api/internal/boot", headers=headers).status_code == 404


def test_without_a_configured_secret_the_routes_are_off(db_url, tmp_path):
    web = signed_in(db_url, tmp_path)
    assert web.post(STEP, headers=SECRET).status_code == 404


def test_a_step_with_nothing_due_does_nothing(web):
    assert web.post(STEP, headers=SECRET).json() == {"worked": False}


def test_boot_is_cold_only_on_the_first_call(web, monkeypatch):
    monkeypatch.setattr(internal, "_boot_calls", [0])
    first = web.get("/api/internal/boot", headers=SECRET).json()
    second = web.get("/api/internal/boot", headers=SECRET).json()
    assert (first["cold"], second["cold"]) == (True, False)


def test_on_vercel_a_step_starts_the_next_one(monkeypatch):
    sent = []
    monkeypatch.setenv("VERCEL_URL", "replora-abc.vercel.app")
    monkeypatch.setenv("VERCEL_AUTOMATION_BYPASS_SECRET", "bypass")
    monkeypatch.setattr(internal.urllib.request, "urlopen",
                        lambda request, timeout: sent.append((request, timeout)))  # fmt: skip

    internal.next_step("s3cret")

    ((request, timeout),) = sent
    assert (request.full_url, request.method, timeout) == (
        "https://replora-abc.vercel.app/api/internal/worker/step", "POST", 1,
    )  # fmt: skip
    assert request.get_header("X-worker-secret") == "s3cret"
    assert request.get_header("X-vercel-protection-bypass") == "bypass"


@pytest.mark.parametrize("error", [
    URLError("dns"),
    HTTPError("https://x", 502, "Bad Gateway", Message(), None),
    ConnectionRefusedError(),
])  # fmt: skip
def test_a_failed_kick_never_fails_the_step_that_already_ran(monkeypatch, caplog, error):
    monkeypatch.setenv("VERCEL_URL", "replora-abc.vercel.app")

    def refuse(request, timeout):
        raise error

    monkeypatch.setattr(internal.urllib.request, "urlopen", refuse)

    internal.next_step("s3cret")

    assert "next worker step not started" in caplog.text


def test_a_kick_that_times_out_was_started_and_logs_nothing(monkeypatch, caplog):
    monkeypatch.setenv("VERCEL_URL", "replora-abc.vercel.app")

    def slow(request, timeout):
        raise TimeoutError

    monkeypatch.setattr(internal.urllib.request, "urlopen", slow)

    internal.next_step("s3cret")

    assert "next worker step" not in caplog.text


def test_locally_the_worker_process_chains_instead(monkeypatch):
    monkeypatch.delenv("VERCEL_URL", raising=False)
    monkeypatch.setattr(internal.urllib.request, "urlopen", lambda *a, **k: pytest.fail("called"))

    internal.next_step("s3cret")
