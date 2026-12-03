"""T8.8 (S‑17, S‑51): error bodies show no stack trace, SQL or path. `conftest.py` scans every
error response of the suite with `assert_no_leak`; these tests prove the scanner and the 500."""

import pytest
from fastapi.testclient import TestClient
from leaks import assert_no_leak
from sqlalchemy.exc import OperationalError

from app.config import Settings
from app.main import create_app


@pytest.mark.parametrize(
    "body",
    [
        'Traceback (most recent call last):\n  File "app/x.py", line 1',
        "error in D:\\Projects\\replora\\backend\\app\\db\\repos.py",
        "(psycopg.errors.UniqueViolation) duplicate key",
        "SELECT users.id FROM users WHERE users.email = %(email)s",
        'UPDATE runs SET state = "RUNNING"',
        "/home/runner/work/replora/.venv/lib/python3.14/site-packages/fastapi",
    ],
)
def test_the_scanner_finds_each_kind_of_leak(body):
    with pytest.raises(AssertionError):
        assert_no_leak(500, body)


def test_the_scanner_lets_a_clean_problem_through():
    assert_no_leak(422, '{"code":"VALIDATION_FAILED","title":"Validation failed","status":422}')


def _database_down() -> None:
    raise OperationalError(
        "SELECT runs.id FROM runs WHERE runs.workspace_id = %(ws)s",
        {"ws": "w"},
        Exception('connection to server at "db.internal" (10.0.0.5), port 5432 failed'),
    )


def test_a_database_error_is_a_bare_500_with_a_correlation_id():
    app = create_app(Settings(_env_file=None))
    app.add_api_route("/test/db", _database_down, tags=["test"])
    client = TestClient(app, raise_server_exceptions=False)

    response = client.get("/test/db")

    assert response.status_code == 500
    assert response.json() == {
        "type": "about:blank", "title": "Internal Server Error", "status": 500,
        "code": "INTERNAL_ERROR", "correlation_id": response.headers["X-Request-ID"],
    }  # fmt: skip
