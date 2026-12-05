"""P12.4 and S-73: each workspace's tokens for the AI planner, per UTC day (T12.5)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from web import signed_in

from app.planner import budget

NOON = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def spend(web, tokens, at=NOON):
    with web.app.state.sessions.begin() as session:
        budget.spend(session, UUID(web.ws), tokens, at)


def wait(web, ws=None, at=NOON):
    with web.app.state.sessions() as session:
        return budget.wait(session, UUID(ws or web.ws), at)


def test_nothing_used_is_within_budget(web):
    assert wait(web) is None


def test_spends_add_up_and_the_limit_gives_the_seconds_to_wait(web):
    spend(web, 150_000)
    spend(web, 49_999)
    assert wait(web) is None
    spend(web, 1)

    assert wait(web) == 12 * 3600


def test_the_next_utc_day_starts_again(web):
    spend(web, 200_000)

    assert wait(web, at=NOON + timedelta(hours=12)) is None


def test_another_workspace_has_its_own_budget(web):
    spend(web, 200_000)
    other = web.post("/api/v1/workspaces", json={"name": "Team"}).json()["id"]

    assert wait(web, ws=other) is None
