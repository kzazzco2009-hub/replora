"""P8.6 audit: every API error is RFC 9457 problem+json with a stable `code` from the catalogue.

`app/storage` is left out on purpose: it is the local stand-in for Supabase's signed URLs, outside
the contract (in production, Supabase answers those requests with its own errors).
"""

import ast
import json
from pathlib import Path

import pytest

from app.config import REPO_ROOT

APP = Path(__file__).resolve().parents[2] / "app"
CATALOGUE = json.loads((REPO_ROOT / "contracts/error-codes.json").read_text(encoding="utf-8"))
PROBLEM_CODES = {code: entry["status"] for code, entry in CATALOGUE["problem_codes"].items()}
WS = "01937a5e-7f00-7000-8000-000000000001"
DRAFTS = f"/api/v1/workspaces/{WS}/drafts"
JSON = {"Content-Type": "application/json"}


def raised_problems():
    """Every `ProblemError(status, "CODE", …)` and `ProblemDetails(status=…, code=…)` in `app/`."""
    for path in sorted(APP.rglob("*.py")):
        if "storage" in path.relative_to(APP).parts:
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            name = getattr(getattr(node, "func", None), "id", None)
            if name == "ProblemError":
                status, code = node.args[:2]
            elif name == "ProblemDetails" and path.name != "problem.py":  # its own plumbing
                given = {k.arg: k.value for k in node.keywords}
                if "code" not in given:
                    continue
                status, code = given["status"], given["code"]
            else:
                continue
            where = f"{path.relative_to(APP)}:{node.lineno}"
            yield where, getattr(status, "value", None), getattr(code, "value", None)


@pytest.mark.parametrize(("where", "status", "code"), list(raised_problems()))
def test_every_raised_code_is_in_the_catalogue_with_its_status(where, status, code):
    assert isinstance(status, int) and isinstance(code, str), f"{where}: not a literal"
    assert PROBLEM_CODES.get(code) == status, where


def test_the_audit_finds_the_raised_codes():
    assert len(list(raised_problems())) > 30


def test_every_documented_error_is_problem_json(openapi):
    for path, operations in openapi["paths"].items():
        for method, operation in operations.items():
            for status, response in operation["responses"].items():
                if status.isdigit() and int(status) >= 400:
                    assert set(response.get("content", {})) == {"application/problem+json"}, (
                        method, path, status,
                    )  # fmt: skip


@pytest.mark.parametrize(
    ("method", "path", "kwargs", "status"),
    [
        ("GET", "/api/v1/nope", {}, 404),
        ("DELETE", "/api/v1/templates", {}, 405),
        ("POST", DRAFTS, {"content": b"{bad", "headers": JSON}, 422),
        ("POST", DRAFTS, {"content": b"{}", "headers": {"Content-Type": "text/plain"}}, 422),
        ("POST", DRAFTS, {"data": {"file_ids": "x"}}, 422),
        ("GET", "/api/v1/workspaces/not-a-uuid/files", {}, 422),
        ("POST", DRAFTS, {"content": b"x" * (1024 * 1024 + 1), "headers": JSON}, 413),
    ],
    ids=["unknown path", "wrong method", "bad JSON", "text/plain", "form", "bad UUID", "too large"],
)
def test_framework_errors_are_catalogued_problem_json(client, method, path, kwargs, status):
    response = client.request(method, path, **kwargs)

    assert response.status_code == status
    assert response.headers["content-type"] == "application/problem+json"
    body = response.json()
    assert PROBLEM_CODES[body["code"]] == status
    assert body["correlation_id"] == response.headers["X-Request-ID"]
