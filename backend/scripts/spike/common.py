"""Shared helpers for the P8.8 spike scripts: a client for a protected Vercel preview.

Run from `backend/`: `uv run python scripts/spike/<name>.py <preview-url>`. Secrets come from
`P88_BYPASS` and `P88_WORKER_SECRET` (set them with `Read-Host`; some Windows terminals take no
input in a `getpass` prompt), else a `getpass` prompt; they are never printed. Each script ends
with `RESULT …` lines for the session log.
"""

import getpass
import http.cookiejar
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


class Client:
    def __init__(self, base: str, bypass: str) -> None:
        self.base, self.bypass, self.ws = base.rstrip("/"), bypass, ""
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def csrf(self) -> str:
        return next((cookie.value for cookie in self.jar if cookie.name == "replora_csrf"), "")

    def call(self, method: str, path: str, body=None, headers=None):
        """`(status, json-or-bytes, seconds)` of one request to the preview."""
        sent = {"x-vercel-protection-bypass": self.bypass, "X-CSRF-Token": self.csrf()}
        sent |= headers or {}
        data = None
        if body is not None:
            data, sent["Content-Type"] = json.dumps(body).encode(), "application/json"
        request = urllib.request.Request(self.base + path, data=data, method=method, headers=sent)
        started = time.perf_counter()
        try:
            with self.opener.open(request, timeout=120) as response:  # noqa: S310 (the preview)
                status, payload, kind = response.status, response.read(), response.headers
        except urllib.error.HTTPError as error:
            status, payload, kind = error.code, error.read(), error.headers
        seconds = time.perf_counter() - started
        if payload and "json" in kind.get("Content-Type", ""):
            payload = json.loads(payload)
        return status, payload, seconds


def etag(client: Client, path: str) -> str:
    """The `ETag` of a GET (to send back as `If-Match`)."""
    headers = {"x-vercel-protection-bypass": client.bypass}
    request = urllib.request.Request(client.base + path, headers=headers)
    with client.opener.open(request, timeout=60) as response:  # noqa: S310 (the preview)
        return response.headers["ETag"]


def secret(name: str) -> str:
    """From the environment variable `name` (set with `Read-Host`), else a hidden prompt."""
    return os.environ.get(name) or getpass.getpass(f"{name}: ")


def signed_in(base: str) -> Client:
    """A new throwaway account on the preview (register, then login)."""
    client = Client(base, secret("P88_BYPASS"))
    status = client.call("GET", "/api/v1/health")[0]
    assert status == 200, f"bypass rejected ({status}); read {len(client.bypass)} characters"
    client.call("GET", "/api/v1/auth/csrf")
    email, password = f"spike-{uuid.uuid4().hex[:8]}@example.com", uuid.uuid4().hex * 2
    account = {"email": email, "password": password, "display_name": "Spike", "locale": "en"}
    status, body, _ = client.call("POST", "/api/v1/auth/register", account)
    assert status == 202, (status, body)
    status, body, seconds = client.call("POST", "/api/v1/auth/login",
                                        {"email": email, "password": password})  # fmt: skip
    assert status == 200, (status, body)
    print(f"RESULT pooler: login 200 in {seconds:.2f}s (a DB read and write through 6543)")
    client.ws = client.call("GET", "/api/v1/auth/me")[1]["memberships"][0]["id"]
    return client


def upload(client: Client, name: str, data: bytes) -> dict:
    """upload-intent, the PUT to the returned URL (Supabase, or a local path), then complete."""
    files = f"/api/v1/workspaces/{client.ws}/files"
    intent = {"display_name": name, "size": len(data), "content_type": "application/octet-stream"}
    status, answer, _ = client.call("POST", f"{files}/upload-intent", intent)
    assert status == 201, answer
    target = answer["upload"]
    url = urllib.parse.urljoin(client.base + "/", target["url"])
    put = urllib.request.Request(url, data=data, method=target["method"],
                                 headers=target["headers"])  # fmt: skip
    started = time.perf_counter()
    with urllib.request.urlopen(put, timeout=900) as response:  # noqa: S310 (Supabase https)
        put_status = response.status
    put_seconds = time.perf_counter() - started
    status, file, _ = client.call("POST", f"{files}/{answer['file_id']}/complete")
    assert status == 200, file
    return file | {"put_status": put_status, "put_seconds": put_seconds}
