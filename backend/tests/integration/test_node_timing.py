"""`RunNode.started_at` (contract since G8): every finished node says when it started."""

from datetime import datetime

import pytest
from web import reconciled, signed_in


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def test_every_finished_node_has_its_start_and_end(web):
    run = reconciled(web)

    for node in run["nodes"]:
        started, finished = node["started_at"], node["finished_at"]
        assert started is not None, node["node_id"]
        assert datetime.fromisoformat(started) <= datetime.fromisoformat(finished)
