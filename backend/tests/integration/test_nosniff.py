"""S‑66 (API part, found by the P17.5 ZAP scan): every response says `nosniff`."""

import pytest
from web import signed_in


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


@pytest.mark.parametrize(("method", "path"), [
    ("GET", "/api/v1/health"),
    ("GET", "/api/v1/operations"),
    ("GET", "/api/v1/auth/csrf"),
    ("GET", "/api/v1/workspaces/not-a-uuid/runs"),
    ("POST", "/api/v1/auth/login"),
    ("GET", "/nothing-here"),
])  # fmt: skip
def test_every_response_says_nosniff(web, method, path):
    response = web.request(method, path, json={} if method == "POST" else None)

    assert response.headers["x-content-type-options"] == "nosniff"
