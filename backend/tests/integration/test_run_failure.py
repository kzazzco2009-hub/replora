"""A failed run says why: the node that failed and its code, in `GET /runs/{id}`."""

import pytest
from sqlalchemy import select
from test_worker import approved_run, drain, get
from web import signed_in

from app.db import models as m
from app.worker import work_once


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def damage(web, model, **where) -> None:
    with web.app.state.sessions() as session:
        key = session.scalars(select(model).filter_by(**where)).one().storage_key
    web.app.state.storage.put(key, b"not what was recorded")


def shown(run: dict) -> dict:
    return {n["node_id"]: (n["state"], n["error_code"]) for n in run["nodes"]}


def test_a_node_that_failed_and_the_one_it_blocked_are_shown(web):
    run = approved_run(web)
    for _ in range(2):  # left and right are parsed
        work_once(web.app.state.sessions, web.app.state.storage)
    damage(web, m.Artifact, node_id="left")

    drain(web)

    done = get(web, run)
    assert done["state"] == "FAILED"
    assert shown(done) == {
        "left": ("DONE", None), "right": ("DONE", None),
        "compare": ("FAILED", "FILE_INTEGRITY"), "report": ("SKIPPED", None),
    }  # fmt: skip
    compare = next(n for n in done["nodes"] if n["node_id"] == "compare")
    assert (compare["operation_id"], compare["attempt"]) == ("compare", 1)


def test_a_bad_input_file_is_shown_on_the_node_that_reads_it(web):
    run = approved_run(web)
    damage(web, m.File, display_name="orders.csv")

    drain(web)

    assert shown(get(web, run)) == {"left": ("FAILED", "FILE_INTEGRITY")}
