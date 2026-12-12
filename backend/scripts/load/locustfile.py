"""P17.2 load test (NFR‑1, NFR‑7): 50 signed-in users read their workspace; leaks are failures.

Usage: `uv run locust -f scripts/load/locustfile.py --host http://127.0.0.1:8010 --headless
-u 50 -r 10 -t 5m --csv docs/reports/p17-2` after `setup_users.py`. Every user signs in as one
seeded account and reads its own runs, files and outputs. One task asks for another account's
run under its own workspace: anything but 404 is counted as a leak. On a protected Vercel
preview (P18.8), set `VERCEL_PROTECTION_BYPASS`; every request then carries it.
"""

import itertools
import json
import os
import random
from pathlib import Path

from locust import HttpUser, between, task

SEED = json.loads(Path(__file__).with_name("users.json").read_text())
ACCOUNTS = itertools.cycle(SEED["users"])


class Reader(HttpUser):
    wait_time = between(0.5, 1.5)

    def on_start(self) -> None:
        self.me = next(ACCOUNTS)
        if bypass := os.environ.get("VERCEL_PROTECTION_BYPASS"):
            self.client.headers["x-vercel-protection-bypass"] = bypass
        self.client.get("/api/v1/auth/csrf")
        self.client.headers["X-CSRF-Token"] = self.client.cookies["replora_csrf"]
        login = {"email": self.me["email"], "password": SEED["password"]}
        self.client.post("/api/v1/auth/login", json=login)
        self.base = f"/api/v1/workspaces/{self.me['ws']}"
        self.run = f"{self.base}/runs/{self.me['run']}"

    @task(3)
    def run_detail(self) -> None:
        self.client.get(self.run, name="GET run")

    @task(3)
    def run_events(self) -> None:
        self.client.get(f"{self.run}/events?after=0", name="GET run events")

    @task(2)
    def runs_page(self) -> None:
        self.client.get(f"{self.base}/runs?limit=25", name="GET runs")

    @task(2)
    def files_page(self) -> None:
        self.client.get(f"{self.base}/files?limit=25", name="GET files")

    @task(2)
    def preview(self) -> None:
        self.client.get(f"{self.run}/outputs/{self.me['output']}/preview?limit=100",
                        name="GET output preview")  # fmt: skip

    @task(1)
    def outputs(self) -> None:
        self.client.get(f"{self.run}/outputs", name="GET outputs")

    @task(1)
    def me_and_registry(self) -> None:
        self.client.get("/api/v1/auth/me", name="GET me")
        self.client.get("/api/v1/operations", name="GET operations")

    @task(1)
    def leak_probe(self) -> None:
        others = [u for u in SEED["users"] if u["ws"] != self.me["ws"]]
        other = random.choice(others)  # noqa: S311 (picks a target, not a secret)
        with self.client.get(f"{self.base}/runs/{other['run']}", name="GET other's run (404)",
                             catch_response=True) as response:  # fmt: skip
            if response.status_code == 404:
                response.success()
            elif response.status_code < 300:
                response.failure(f"LEAK: {response.status_code}")
            else:
                response.failure(f"unexpected {response.status_code}")
