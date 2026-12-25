"""Operations v2 Step 2a: `lookup_columns`."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.lookup import lookup_columns
from app.ops.table import Table


def table(columns, *rows, file="a"):
    return Table(columns, [list(r) for r in rows],
                 [{"file_id": file, "row": n, "ops": ["parse_csv@1"]}
                  for n in range(2, len(rows) + 2)])  # fmt: skip


ORDERS = table(["order", "customer"], ("O-1", "C2"), ("O-2", " C1 "), ("O-3", "C2"))
CUSTOMERS = table(["customer", "city", "phone"], ("C1", "القاهرة", "1"), ("C2", "Giza", "2"),
                  file="b")  # fmt: skip


def test_every_row_keeps_its_place_and_gains_the_columns():
    found, warnings = lookup_columns(ORDERS, CUSTOMERS, {"key": "customer", "columns": ["city"]})
    assert found.columns == ["order", "customer", "city"]
    assert found.rows == [["O-1", "C2", "Giza"], ["O-2", " C1 ", "القاهرة"], ["O-3", "C2", "Giza"]]
    assert warnings == []


def test_a_row_without_a_match_stays_with_empty_cells_and_warns():
    orders = table(["order", "customer"], ("O-1", "C9"), ("O-2", "C1"), ("O-3", ""))
    found, warnings = lookup_columns(orders, CUSTOMERS, {"key": "customer", "columns": ["city"]})
    assert [row[2] for row in found.rows] == ["", "القاهرة", ""]
    assert [(w.code, w.params) for w in warnings] == [
        ("LOOKUP_UNMATCHED", {"column": "customer", "count": 2, "keys": ["C9", ""]})]  # fmt: skip


def test_a_key_that_appears_twice_fails_instead_of_picking_one():
    twice = table(["customer", "city"], ("C1", "Cairo"), ("C1 ", "Giza"), ("", "x"), ("", "y"))
    with pytest.raises(OperationError) as error:
        lookup_columns(ORDERS, twice, {"key": "customer", "columns": ["city"]})
    assert (error.value.code, error.value.params) == (
        "LOOKUP_KEY_DUPLICATED", {"column": "customer", "count": 1, "keys": ["C1"]})  # fmt: skip


def test_case_counts_unless_ignored():
    codes = table(["id", "city"], ("c1", "Cairo"), ("c2", "Giza"))
    params = {"key": "customer", "lookup_key": "id", "columns": ["city"]}
    assert lookup_columns(ORDERS, codes, params)[1][0].params["count"] == 3
    found, warnings = lookup_columns(ORDERS, codes, params | {"match": "ignore_case"})
    assert ([row[2] for row in found.rows], warnings) == (["Giza", "Cairo", "Giza"], [])


@pytest.mark.parametrize(("params", "code"), [
    ({"key": "nope", "columns": ["city"]}, "COLUMN_MISSING"),
    ({"key": "customer", "columns": ["nope"]}, "COLUMN_MISSING"),
    ({"key": "customer", "columns": ["customer"]}, "COLUMN_EXISTS"),
])  # fmt: skip
def test_a_wrong_column_fails_with_its_code(params, code):
    with pytest.raises(OperationError) as error:
        lookup_columns(ORDERS, CUSTOMERS, params)
    assert error.value.code == code


def test_lineage_names_both_files():
    found, _ = lookup_columns(ORDERS, CUSTOMERS, {"key": "customer", "columns": ["city"]})
    assert found.lineage[0] == {"file_id": "a", "row": 2, "ops": ["parse_csv@1"],
                                "also": [{"file_id": "b", "row": 3}], "total": 2}  # fmt: skip
