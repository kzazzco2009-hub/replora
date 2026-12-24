"""Operations v2 Step 1, code PR (d): `split_column` and `merge_columns` (#473 §7, §8)."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.columns import merge_columns, split_column
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table


def table(columns, *rows) -> Table:
    lineage = [{"file": "a.csv", "row": i + 2} for i in range(len(rows))]
    return Table(list(columns), [list(r) for r in rows], lineage)


NAMES = table(["id", "name"], ["1", "Mohamed Abd El Rahman"], ["2", "  Ali  "], ["3", ""],
              ["4", "محمد  أحمد علي"])  # fmt: skip


def test_split_from_the_start_keeps_the_rest_in_the_last_column():
    out = split_column(NAMES, {"column": "name", "separator": " ", "into": ["first", "last"]})
    assert out.columns == ["id", "first", "last"]
    assert out.rows == [["1", "Mohamed", "Abd El Rahman"], ["2", "Ali", ""], ["3", "", ""],
                        ["4", "محمد", "أحمد علي"]]  # fmt: skip
    assert out.lineage == NAMES.lineage


def test_split_from_the_end_keeps_compound_first_names_and_can_keep_the_original():
    out = split_column(NAMES, {"column": "name", "separator": " ", "into": ["first", "last"],
                               "from": "end", "keep_original": True})  # fmt: skip
    assert out.columns == ["id", "name", "first", "last"]
    assert [row[2:] for row in out.rows] == [["Mohamed Abd El", "Rahman"], ["", "Ali"], ["", ""],
                                             ["محمد  أحمد", "علي"]]  # fmt: skip


def test_a_separator_other_than_space_is_exact():
    data = table(["d"], ["2026-12-15"], ["2026--1"])
    out = split_column(data, {"column": "d", "separator": "-", "into": ["y", "m", "day"]})
    assert out.rows == [["2026", "12", "15"], ["2026", "", "1"]]


@pytest.mark.parametrize(("params", "code"), [
    ({"column": "nam", "separator": " ", "into": ["a", "b"]}, "COLUMN_MISSING"),
    ({"column": "name", "separator": " ", "into": ["id", "b"]}, "COLUMN_EXISTS"),
    ({"column": "name", "separator": " ", "into": ["a", "a"]}, "COLUMN_EXISTS"),
])  # fmt: skip
def test_split_fails_on_a_missing_column_or_a_taken_name(params, code):
    with pytest.raises(OperationError) as error:
        split_column(NAMES, params)
    assert error.value.code == code


def test_a_split_that_would_pass_the_cell_cap_fails_before_building_rows(monkeypatch):
    monkeypatch.setattr("app.ops.table.MAX_CELLS", 8)
    with pytest.raises(OperationError) as error:
        split_column(NAMES, {"column": "name", "separator": " ", "into": ["a", "b"]})
    assert (error.value.code, error.value.params) == ("TABLE_TOO_LARGE", {"limit": 8})


ADDRESS = table(["street", "city", "zip"], ["5 Nile St", "Cairo", "11511"], ["", "Giza", " "])


def test_merge_skips_empty_cells_and_replaces_the_originals_in_place():
    out = merge_columns(ADDRESS, {"columns": ["street", "city"], "into": "address",
                                  "separator": ", "})  # fmt: skip
    assert out.columns == ["address", "zip"]
    assert out.rows == [["5 Nile St, Cairo", "11511"], ["Giza", " "]]
    assert out.lineage == ADDRESS.lineage


def test_merge_can_keep_empty_cells_and_the_originals():
    out = merge_columns(ADDRESS, {"columns": ["city", "zip"], "into": "where", "separator": "|",
                                  "skip_empty": False, "keep_originals": True})  # fmt: skip
    assert out.columns == ["street", "city", "zip", "where"]
    assert [row[-1] for row in out.rows] == ["Cairo|11511", "Giza| "]


def test_merge_may_reuse_a_merged_name_only_when_the_originals_go():
    out = merge_columns(ADDRESS, {"columns": ["street", "city"], "into": "city"})
    assert out.columns == ["city", "zip"]
    assert out.rows[0] == ["5 Nile St Cairo", "11511"]
    for params in ({"columns": ["street", "city"], "into": "city", "keep_originals": True},
                   {"columns": ["street", "city"], "into": "zip"}):  # fmt: skip
        with pytest.raises(OperationError) as error:
            merge_columns(ADDRESS, params)
        assert (error.value.code, error.value.params["column"]) == ("COLUMN_EXISTS", params["into"])


@pytest.mark.parametrize(("op", "params", "required"), [
    ("split_column", {"column": "name", "separator": " ", "into": ["a", "b"]},
     ["column", "separator", "into"]),
    ("merge_columns", {"columns": ["id", "name"], "into": "both"}, ["columns", "into"]),
])  # fmt: skip
def test_the_handlers_are_registered_and_stamp_the_lineage(op, params, required):
    assert REGISTRY.get(op, 1).params_schema["required"] == required
    out = Table.from_data(HANDLERS[op, 1]({"table": NAMES.to_data()}, params).outputs["table"])
    assert all(source["ops"] == [f"{op}@1"] for source in out.lineage)
