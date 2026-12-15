"""Shared fixtures: an app that never reads the developer's `.env` or `.data/replora.db`, its
OpenAPI document, and a database URL for the persistence tests (P4.7)."""

import os

import pytest
from fastapi.testclient import TestClient
from leaks import assert_no_leak
from sqlalchemy import make_url, text

from app.auth.access import authorize
from app.config import Settings
from app.db.base import Base
from app.db.engine import make_engine
from app.main import create_app

_request = TestClient.request


def _scanned_request(self, *args, **kwargs):
    """T8.8: every error response of every test is scanned for leaks."""
    response = _request(self, *args, **kwargs)
    if response.status_code >= 400:
        assert_no_leak(response.status_code, response.text)
    return response


TestClient.request = _scanned_request


def checked_test_url(url: str | None) -> str | None:
    """The suite drops the `public` schema of this database, so it must be a `*_test` one (a
    staging run points at `replora_test` on the Supabase server, never at its `postgres`)."""
    if url is not None and not (make_url(url).database or "").endswith("_test"):
        raise pytest.UsageError("TEST_DATABASE_URL must name a database ending in _test")
    return url


TEST_DATABASE_URL = checked_test_url(os.environ.get("TEST_DATABASE_URL"))
"""Set in CI's Postgres job. Unset, every database test uses a fresh SQLite file."""


def _reset_postgres(url: str) -> None:
    engine = make_engine(url)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    engine.dispose()


@pytest.fixture
def db_url(tmp_path):
    """An empty database: a new SQLite file, or the CI Postgres with its schema reset."""
    if TEST_DATABASE_URL is None:
        yield f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
        return
    _reset_postgres(TEST_DATABASE_URL)
    yield TEST_DATABASE_URL
    _reset_postgres(TEST_DATABASE_URL)


def with_csrf(client: TestClient) -> TestClient:
    """Send the current `replora_csrf` cookie as `X-CSRF-Token`, as the browser client does."""
    client.get("/api/v1/auth/csrf")

    def copy_token(request) -> None:
        tokens = [cookie.value for cookie in client.cookies.jar if cookie.name == "replora_csrf"]
        if tokens:
            request.headers["X-CSRF-Token"] = tokens[-1]

    client.event_hooks["request"].append(copy_token)
    return client


def stub_app(database_url: str):
    """The app for contract-stub tests, on an empty database of its own. Access control is off
    here, because `tests/integration/test_permissions.py` covers it for every route."""
    Base.metadata.create_all(make_engine(database_url))
    app = create_app(Settings(_env_file=None, database_url=database_url))
    app.dependency_overrides[authorize] = lambda: None
    return app


@pytest.fixture(scope="module")
def stub_db(tmp_path_factory) -> str:
    return f"sqlite:///{(tmp_path_factory.mktemp('stub') / 'stub.db').as_posix()}"


@pytest.fixture(scope="module")
def client(stub_db) -> TestClient:
    return with_csrf(TestClient(stub_app(stub_db)))


@pytest.fixture(scope="module")
def openapi(client: TestClient) -> dict:
    return client.get("/openapi.json").json()


@pytest.fixture(scope="module")
def schemas(openapi: dict) -> dict:
    return openapi["components"]["schemas"]
