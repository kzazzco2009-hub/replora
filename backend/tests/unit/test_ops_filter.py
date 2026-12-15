"""Operations v2 Step 1, code PR (b): `filter_rows` (#473 §2)."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.filter import filter_rows
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table

CELLS = ["Cairo", " cairo ", "Giza", "القاهرة", ""]


def table(*cells: str) -> Table:
    lineage = [{"file": "a.csv", "row": i + 2} for i in range(len(cells))]
    return Table(["v"], [[c] for c in cells], lineage)


def kept(data: Table, **params) -> list[str]:
    result, _ = filter_rows(data, {"column": "v", **params})
    return [row[0] for row in result.rows]


@pytest.mark.parametrize(("test", "value", "expected"), [
    ("equals", "CAIRO", ["Cairo", " cairo "]),
    ("not_equals", "cairo", ["Giza", "القاهرة", ""]),
    ("contains", "ai", ["Cairo", " cairo "]),
    ("not_contains", "ai", ["Giza", "القاهرة", ""]),
    ("starts_with", "gi", ["Giza"]),
    ("ends_with", "رة", ["القاهرة"]),
    ("greater", "cairo", ["Giza", "القاهرة"]),
])  # fmt: skip
def test_text_tests_trim_and_ignore_case(test, value, expected):
    assert kept(table(*CELLS), test=test, value=value) == expected


def test_empty_one_of_and_not_empty():
    assert kept(table(*CELLS), test="empty") == [""]
    assert kept(table(*CELLS), test="not_empty") == CELLS[:4]
    assert kept(table(*CELLS), test="one_of", values=["giza", "القاهرة"]) == ["Giza", "القاهرة"]


AMOUNTS = ["10", "1,250.50", "٣٠٠", "(5)", "", "n/a"]


@pytest.mark.parametrize(("test", "params", "expected"), [
    ("greater", {"value": "10"}, ["1,250.50", "٣٠٠"]),
    ("greater_or_equal", {"value": "10"}, ["10", "1,250.50", "٣٠٠"]),
    ("less", {"value": "10"}, ["(5)"]),
    ("less_or_equal", {"value": "10.0"}, ["10", "(5)"]),
    ("equals", {"value": "300"}, ["٣٠٠"]),
    ("between", {"value": "10", "upper": "300"}, ["10", "٣٠٠"]),
    ("one_of", {"values": ["10", "-5"]}, ["10", "(5)"]),
])  # fmt: skip
def test_number_tests_read_both_digit_styles(test, params, expected):
    assert kept(table(*AMOUNTS), test=test, **params, **{"as": "number"}) == expected


def test_unreadable_cells_never_match_and_go_to_review():
    result, warnings = filter_rows(table(*AMOUNTS), {"column": "v", "test": "greater", "value": "0",
                                                     "as": "number"})  # fmt: skip
    assert [row[0] for row in result.rows] == ["10", "1,250.50", "٣٠٠"]
    found = [(w.code, w.params) for w in warnings]
    assert found == [("FILTER_UNREADABLE", {"column": "v", "count": 1, "rows": [6]})]


def test_dates_are_iso_and_between_is_inclusive():
    data = table("2026-01-31", "2026-02-01", "2026-12-15", "31/01/2026")
    assert kept(data, test="between", value="2026-02-01", upper="2026-12-15", **{"as": "date"}) == [
        "2026-02-01", "2026-12-15"]  # fmt: skip
    params = {"column": "v", "test": "less", "value": "2026-02-01", "as": "date"}
    _, warnings = filter_rows(data, params)
    assert warnings[0].params == {"column": "v", "count": 1, "rows": [4]}


@pytest.mark.parametrize("params", [
    {"test": "greater", "value": "ten", "as": "number"},
    {"test": "between", "value": "1", "as": "number"},
    {"test": "less", "value": "15/12/2026", "as": "date"},
    {"test": "one_of", "values": ["1", "x"], "as": "number"},
    {"test": "equals"},
])  # fmt: skip
def test_a_value_that_cannot_be_read_fails_before_any_row(params):
    with pytest.raises(OperationError) as error:
        filter_rows(table(*AMOUNTS), {"column": "v", **params})
    assert error.value.code == "FILTER_VALUE_INVALID"


def test_a_missing_column_fails():
    with pytest.raises(OperationError) as error:
        filter_rows(table("x"), {"column": "w", "test": "empty"})
    assert (error.value.code, error.value.params) == ("COLUMN_MISSING", {"column": "w"})


def test_an_empty_table_stays_empty_and_kept_rows_keep_their_lineage():
    assert kept(table(), test="not_empty") == []
    result = HANDLERS["filter_rows", 1](
        {"table": table(*CELLS).to_data()}, {"column": "v", "test": "equals", "value": "giza"}
    )
    out = Table.from_data(result.outputs["table"])
    assert out.lineage == [{"file": "a.csv", "row": 4, "ops": ["filter_rows@1"]}]
    assert REGISTRY.get("filter_rows", 1).params_schema["required"] == ["column", "test"]
