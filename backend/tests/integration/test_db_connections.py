"""P18.8: on serverless with `NullPool`, every session opens a new connection to the pooler.

The caller check and the workspace access check share one; the handler takes the other.
"""

from sqlalchemy import event
from web import signed_in


def checkouts(client, path: str) -> int:
    engine = client.app.state.sessions.kw["bind"]
    count = 0

    def counted(*_) -> None:
        nonlocal count
        count += 1

    event.listen(engine, "checkout", counted)
    try:
        assert client.get(path).status_code == 200
    finally:
        event.remove(engine, "checkout", counted)
    return count


def test_a_workspace_read_uses_two_connections(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)

    assert checkouts(client, f"/api/v1/workspaces/{client.ws}/runs") == 2


def test_a_signed_in_read_uses_two_connections(db_url, tmp_path):
    client = signed_in(db_url, tmp_path)

    assert checkouts(client, "/api/v1/auth/me") == 2
