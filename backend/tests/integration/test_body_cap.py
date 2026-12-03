"""S‑53 request limits: a JSON request body is at most 1 MiB, else 413 `BODY_TOO_LARGE`."""

import asyncio
import json

import pytest
from web import signed_in, upload

from app.api.body_cap import MAX_BODY, BodyCapMiddleware

ORDERS = b"order_id,amount\n" + b"O-101,100\n" * 200_000  # about 2 MiB


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def drafts(web):
    return f"/api/v1/workspaces/{web.ws}/drafts"


def padded(size):
    """A JSON draft request of exactly `size` bytes."""
    body = {"file_ids": [], "planner": "template", "template_id": "reconcile", "prompt": ""}
    body["prompt"] = "x" * (size - len(json.dumps(body)))
    return json.dumps(body).encode()


def assert_too_large(response):
    assert response.status_code == 413
    assert response.headers["Content-Type"] == "application/problem+json"
    problem = response.json()
    assert problem["code"] == "BODY_TOO_LARGE"
    assert problem["correlation_id"] == response.headers["X-Request-ID"]


def test_a_declared_body_over_the_cap_is_refused(web):
    content = padded(MAX_BODY + 1)

    assert_too_large(
        web.post(drafts(web), content=content, headers={"Content-Type": "application/json"})
    )


def test_a_streamed_body_over_the_cap_is_refused(web):
    content = padded(MAX_BODY + 1)
    chunks = (content[i : i + 65_536] for i in range(0, len(content), 65_536))

    assert_too_large(
        web.post(drafts(web), content=chunks, headers={"Content-Type": "application/json"})
    )


def test_a_body_at_the_cap_reaches_the_route(web):
    response = web.post(
        drafts(web), content=padded(MAX_BODY), headers={"Content-Type": "application/json"}
    )

    assert response.status_code == 422  # the prompt and file_ids limits, not the body cap
    assert {item["path"] for item in response.json()["errors"]} >= {"body.prompt"}


def test_file_uploads_are_not_capped(web):
    assert len(ORDERS) > MAX_BODY

    assert upload(web, "orders.csv", ORDERS)["status"] == "ready"


def test_a_response_already_started_is_not_answered_twice():
    """A route that answers before reading its whole body: the cap must not send a second start."""
    sent = []

    async def early(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        while (await receive()).get("more_body"):
            pass

    chunks = iter([{"type": "http.request", "body": b"x" * MAX_BODY, "more_body": True},
                   {"type": "http.request", "body": b"x", "more_body": False}])  # fmt: skip

    async def receive():
        return next(chunks)

    async def send(message):
        sent.append(message["type"])

    scope = {"type": "http", "method": "POST", "path": "/api/v1/x", "headers": []}
    asyncio.run(BodyCapMiddleware(early)(scope, receive, send))

    assert sent.count("http.response.start") == 1
