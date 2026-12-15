"""`RunNode.rows_in` / `rows_out` (Step 1 CR #476, design #473 §10): a step's table rows."""

import pytest
from web import reconciled, signed_in


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def test_table_steps_count_their_rows_and_other_steps_give_null(web):
    run = reconciled(web)

    counts = {(n["operation_id"], n["rows_in"], n["rows_out"]) for n in run["nodes"]}
    assert ("parse_csv", None, 3) in counts  # a file in, a table out
    assert ("parse_json", None, 3) in counts
    assert ("compare", 6, None) in counts  # two tables in, a report out
    tables = {"parse_csv", "parse_json", "compare"}
    assert all(n["rows_in"] is n["rows_out"] is None for n in run["nodes"]
               if n["operation_id"] not in tables)  # fmt: skip
