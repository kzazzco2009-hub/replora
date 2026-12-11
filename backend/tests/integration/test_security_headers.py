"""S‑80, S‑82 (API part of P19.4) and S‑66: every API response carries the security headers.

`nosniff` came from the P17.5 ZAP scan; `Cross-Origin-Resource-Policy` was its deferred warning.
The frontend loads no API URL as an image, frame or script (downloads are navigations), so
`same-origin` blocks nothing it uses. T19.4 checks them again on the production address.
"""

import pytest
from fastapi.testclient import TestClient
from web import signed_in

from app.config import Settings
from app.main import create_app

HEADERS = {
    "x-content-type-options": "nosniff",
    "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
    "referrer-policy": "no-referrer",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
}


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
def test_every_response_carries_the_security_headers(web, method, path):
    response = web.request(method, path, json={} if method == "POST" else None)

    assert {name: response.headers.get(name) for name in HEADERS} == HEADERS


def test_the_permissions_policy_turns_off_browser_features(web):
    policy = web.get("/api/v1/health").headers["permissions-policy"]

    assert {"camera=()", "microphone=()", "geolocation=()", "payment=()"} <= set(policy.split(", "))


def test_the_development_docs_page_can_still_load_its_scripts(tmp_path):
    """`/docs` (Swagger UI, never in production: S‑84) loads from a CDN, so it has no CSP."""
    settings = Settings(app_env="development", data_dir=tmp_path, _env_file=None)
    response = TestClient(create_app(settings)).get("/docs")

    assert response.status_code == 200
    assert "content-security-policy" not in response.headers
    assert response.headers["x-content-type-options"] == "nosniff"
