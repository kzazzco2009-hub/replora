"""T8.5 cursor pagination: stable under inserts and deletes, no duplicates or gaps, limit 1-100."""

from datetime import UTC, datetime
from uuid import UUID

import pytest
from sqlalchemy import update
from web import signed_in, upload

from app.db import models as m

CSV = b"order_id,amount\nO-1,1\n"


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def files_url(web, ws=None):
    return f"/api/v1/workspaces/{ws or web.ws}/files"


def uploaded(web, count):
    """File ids, newest first (the list order)."""
    return [upload(web, f"f{k}.csv", CSV)["id"] for k in range(count)][::-1]


def page(web, cursor=None, limit=2, ws=None):
    params = {"limit": limit} | ({"cursor": cursor} if cursor else {})
    response = web.get(files_url(web, ws), params=params)
    assert response.status_code == 200, response.text
    body = response.json()
    return [item["id"] for item in body["items"]], body["next_cursor"]


def walk(web, between=lambda: None):
    seen, cursor = [], None
    while True:
        ids, cursor = page(web, cursor)
        seen += ids
        if cursor is None:
            return seen
        between()


def test_inserts_between_pages_cause_no_duplicates_or_gaps(web):
    before = uploaded(web, 5)

    assert walk(web, between=lambda: upload(web, "new.csv", CSV)) == before


def test_the_cursor_survives_the_deletion_of_its_row(web):
    ids = uploaded(web, 5)
    first, cursor = page(web)
    with web.app.state.sessions.begin() as session:
        session.delete(session.get(m.File, UUID(first[-1])))

    rest, _ = page(web, cursor, limit=10)

    assert rest == ids[2:]


def test_rows_with_the_same_timestamp_are_ordered_by_id(web):
    ids = uploaded(web, 5)
    with web.app.state.sessions.begin() as session:
        session.execute(update(m.File).values(created_at=datetime(2026, 12, 1, tzinfo=UTC)))

    seen = walk(web)

    assert sorted(seen) == sorted(ids) and len(set(seen)) == 5


def test_a_cursor_from_another_workspace_is_invalid(web):
    uploaded(web, 3)
    _, cursor = page(web)
    other = web.post("/api/v1/workspaces", json={"name": "Other"}).json()["id"]

    response = web.get(files_url(web, other), params={"cursor": cursor})

    assert response.status_code == 422
    assert response.json()["errors"][0]["path"] == "query.cursor"


@pytest.mark.parametrize("path", ["files", "runs", "audit"])
@pytest.mark.parametrize("limit", [0, 101])
def test_limit_is_between_1_and_100(web, path, limit):
    response = web.get(f"/api/v1/workspaces/{web.ws}/{path}", params={"limit": limit})

    assert response.status_code == 422
    assert response.json()["errors"][0]["path"] == "query.limit"
