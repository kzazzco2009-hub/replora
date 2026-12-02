"""P8.5 caching: `ETag` and `If-None-Match` (304) on GETs, `Cache-Control` per resource (T8.4)."""

import json

import pytest
from web import signed_in, upload

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\n"
PAYMENTS = json.dumps([{"order_id": "O-101", "amount": 100}]).encode()


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def revalidate(web, url):
    first = web.get(url)
    return first, web.get(url, headers={"If-None-Match": first.headers["ETag"]})


@pytest.mark.parametrize("path", ["/api/v1/auth/me", "/api/v1/workspaces", "/api/v1/templates"])
def test_user_data_is_private_and_revalidates_to_304(web, path):
    first, second = revalidate(web, path)

    assert first.status_code == 200
    assert first.headers["Cache-Control"] == "private, no-cache"
    assert (second.status_code, second.content) == (304, b"")
    assert second.headers["ETag"] == first.headers["ETag"]
    assert second.headers["Cache-Control"] == "private, no-cache"


def test_the_registry_keeps_its_public_hour(web):
    first, second = revalidate(web, "/api/v1/operations")

    assert first.headers["Cache-Control"] == "public, max-age=3600"
    assert second.status_code == 304


def test_a_changed_resource_is_sent_again(web):
    etag = web.get("/api/v1/auth/me").headers["ETag"]
    web.patch("/api/v1/auth/me", json={"display_name": "Someone Else"})

    response = web.get("/api/v1/auth/me", headers={"If-None-Match": etag})

    assert response.status_code == 200
    assert response.headers["ETag"] != etag


@pytest.mark.parametrize("header", ['"other", {etag}', "W/{etag}", "*"])
def test_if_none_match_lists_weak_tags_and_star_match(web, header):
    etag = web.get("/api/v1/auth/me").headers["ETag"]

    response = web.get("/api/v1/auth/me", headers={"If-None-Match": header.format(etag=etag)})

    assert response.status_code == 304


def test_errors_carry_no_etag_and_are_not_cached(web):
    response = web.get(f"/api/v1/workspaces/{web.ws}/runs/01937a5e-7f00-7000-8000-000000000001")

    assert response.status_code == 404
    assert "ETag" not in response.headers
    assert response.headers["Cache-Control"] == "private, no-cache"


def test_a_draft_etag_changes_whenever_its_body_does(web):
    """A no-op PATCH keeps the plan_hash but drops the planner's warnings, so the tag must move."""
    other = b"order_id,paid\nA,1\n"
    ids = [upload(web, n, d)["id"] for n, d in (("o.csv", ORDERS), ("p.csv", other))]
    body = {"file_ids": ids, "planner": "template", "template_id": "merge"}
    created = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body)
    assert created.json()["validation"]["warnings"]  # COLUMNS_DIFFER, dropped by any PATCH
    url = f"/api/v1/workspaces/{web.ws}/drafts/{created.json()['id']}"
    first, second = revalidate(web, url)
    assert first.headers["ETag"] == created.headers["ETag"]
    assert second.status_code == 304

    patched = web.patch(url, json={"definition": created.json()["definition"]},
                        headers={"If-Match": created.headers["ETag"]})  # fmt: skip
    again = web.get(url, headers={"If-None-Match": created.headers["ETag"]})

    assert patched.json()["plan_hash"] == created.json()["plan_hash"]
    assert (again.status_code, again.headers["ETag"]) == (200, patched.headers["ETag"])
