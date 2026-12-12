"""P17.2 setup: N users, each with one finished reconcile run, written to `users.json`.

Usage: `uv run python scripts/load/setup_users.py <database_url> <data_dir> <count>`. Run it on the
database and data dir the server under test uses. Each user registers from its own address, so the
register limit (3 per hour per IP) is not hit. For staging (P18.8), set `SUPABASE_URL` and
`SUPABASE_SECRET_KEY` too: the files then go to the bucket the staging server reads.
"""

import json
import sys
import urllib.request
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.auth.mail import Outbox
from app.config import Settings
from app.main import create_app
from app.worker import work_once

PASSWORD = "a long and unusual load-test passphrase"  # noqa: S105 (throwaway load-test accounts)
ORDERS = b"order_id,amount\n" + b"".join(f"O-{i},{i}\n".encode() for i in range(1, 201))
PAYMENTS = json.dumps([{"order_id": f"O-{i}", "amount": i + (i % 7 == 0)} for i in range(5, 206)])


def app_on(database_url: str, data_dir: str):
    app = create_app(Settings(_env_file=None, database_url=database_url, data_dir=data_dir))
    app.state.mailer = Outbox()
    return app


def account(app, address: str, email: str) -> TestClient:
    """Registered and signed in, with `client.base` set to the personal workspace's path."""
    client = TestClient(app, client=(address, 1))
    client.event_hooks["request"].append(
        lambda r: r.headers.update({"X-CSRF-Token": client.cookies.get("replora_csrf", "")})
    )
    client.get("/api/v1/auth/csrf")
    body = {"email": email, "password": PASSWORD, "display_name": "L", "locale": "en"}
    client.post("/api/v1/auth/register", json=body)
    client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    ws = client.get("/api/v1/auth/me").json()["memberships"][0]["id"]
    client.base = f"/api/v1/workspaces/{ws}"
    return client


def upload(client: TestClient, name: str, data: bytes) -> str:
    body = {"display_name": name, "size": len(data), "content_type": "application/octet-stream"}
    intent = client.post(f"{client.base}/files/upload-intent", json=body).json()
    target = intent["upload"]
    if target["url"].startswith("https://"):  # a Supabase signed URL, outside the in-process app
        put = urllib.request.Request(
            target["url"], data, target["headers"], method=target["method"]
        )
        urllib.request.urlopen(put, timeout=60).close()  # noqa: S310 (our storage's https URL)
    else:
        client.request(target["method"], target["url"], content=data, headers=target["headers"])
    return client.post(f"{client.base}/files/{intent['file_id']}/complete").json()["id"]


def reconcile(client: TestClient, files: list[tuple[str, bytes]]) -> str:
    """Upload, draft, run and approve: the run's id (the worker has not run it yet)."""
    ids = [upload(client, name, data) for name, data in files]
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    draft = client.post(f"{client.base}/drafts", json=body).json()
    runs = f"{client.base}/runs"
    run = client.post(runs, json={"draft_id": draft["id"]},
                      headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip
    client.post(f"{runs}/{run['id']}/approve", json={"plan_hash": run["plan_hash"]},
                headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    return run["id"]


def finish(app) -> None:
    while work_once(app.state.sessions, app.state.storage):
        pass


def user(app, n: int) -> dict:
    email = f"load{n}@example.com"
    client = account(app, f"10.77.{n // 250}.{n % 250 + 1}", email)
    run = reconcile(client, [("orders.csv", ORDERS), ("payments.json", PAYMENTS.encode())])
    finish(app)
    output = client.get(f"{client.base}/runs/{run}/outputs").json()[0]
    return {"email": email, "ws": client.base.rsplit("/", 1)[1], "run": run, "output": output["id"]}


def main(database_url: str, data_dir: str, count: str) -> None:
    app = app_on(database_url, data_dir)
    users = [user(app, n) for n in range(int(count))]
    seed = {"password": PASSWORD, "users": users}
    Path(__file__).with_name("users.json").write_text(json.dumps(seed))
    print(f"{len(users)} users ready")


if __name__ == "__main__":
    main(*sys.argv[1:])
