"""Operations v2 Step 2a: `group_rows` and `pivot_table`."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.group import group_rows, pivot_table
from app.ops.table import Table


def table(columns, *rows):
    return Table(columns, [list(r) for r in rows],
                 [{"file_id": "a", "row": n, "ops": ["parse_csv@1"]}
                  for n in range(2, len(rows) + 2)])  # fmt: skip


SALES = table(["branch", "day", "amount"],
              ("Giza", "2026-02-28", "0.1"), ("Cairo ", "2026-03-05", "١٬٢٠٠٫٥٠"),
              ("Giza", "2026-03-01", "0.2"), ("Cairo", "2026-03-31", "(20)"),
              ("", "", ""))  # fmt: skip


def test_groups_keep_the_order_they_first_appear_in_and_sums_are_exact():
    found, warnings = group_rows(SALES, {"by": ["branch"], "sum": ["amount"]})
    assert found.columns == ["branch", "count", "amount (sum)"]
    assert found.rows == [["Giza", "2", "0.3"], ["Cairo", "2", "1180.50"], ["", "1", ""]]
    assert warnings == []


def test_every_figure_at_once():
    found, _ = group_rows(table(["b", "n"], ("x", "1"), ("x", "2"), ("x", "2")),
                          {"by": ["b"], "count": False, "sum": ["n"], "average": ["n"],
                           "min": ["n"], "max": ["n"]})  # fmt: skip
    assert found.columns == ["b", "n (sum)", "n (average)", "n (min)", "n (max)"]
    assert found.rows == [["x", "5", "1.6667", "1", "2"]]


def test_an_average_is_plain_digits():
    rows = table(["b", "n"], ("x", "1000"), ("x", "3000"))
    assert group_rows(rows, {"by": ["b"], "average": ["n"]})[0].rows == [["x", "2", "2000"]]


@pytest.mark.parametrize(("period", "groups"), [
    ("month", ["2026-02", "2026-03", ""]), ("year", ["2026", ""]),
    ("day", ["2026-02-28", "2026-03-05", "2026-03-01", "2026-03-31", ""]),
])  # fmt: skip
def test_a_period_groups_dates_instead_of_each_day(period, groups):
    found, _ = group_rows(SALES, {"by": ["day"], "period_column": "day", "period": period})
    assert found.columns == [f"day ({period})", "count"]
    assert [row[0] for row in found.rows] == groups


def test_unreadable_cells_are_left_out_and_go_to_review():
    odd = table(["b", "day", "n"], ("x", "2026-03-01", "5"), ("x", "05/03/2026", "abc"))
    found, warnings = group_rows(odd, {"by": ["b"], "period_column": "day", "sum": ["n"]})
    assert found.rows == [["x", "2026-03", "1", "5"], ["x", "", "1", ""]]
    assert [(w.code, w.params) for w in warnings] == [
        ("GROUP_UNREADABLE", {"column": "day", "count": 1, "rows": [2]}),
        ("GROUP_UNREADABLE", {"column": "n", "count": 1, "rows": [2]})]  # fmt: skip


def test_a_name_that_is_taken_fails():
    with pytest.raises(OperationError) as error:
        group_rows(table(["count"], ("1",)), {"by": ["count"]})
    assert error.value.code == "COLUMN_EXISTS"


def test_a_group_lists_100_sources_and_counts_them_all():
    many = table(["b"], *[("x",)] * 250)
    found, _ = group_rows(many, {"by": ["b"]})
    assert (len(found.lineage[0]["also"]), found.lineage[0]["total"]) == (99, 250)
    again, _ = group_rows(Table(["b"], [["x"], ["x"]], found.lineage * 2), {"by": ["b"]})
    assert (len(again.lineage[0]["also"]), again.lineage[0]["total"]) == (99, 500)


def test_pivot_leaves_a_missing_pair_empty_and_orders_months():
    found, warnings = pivot_table(SALES, {"rows": "branch", "columns": "day", "period": "month",
                                          "value": "amount"})  # fmt: skip
    assert found.columns == ["branch", "2026-02", "2026-03", "(empty)"]
    assert found.rows == [["Giza", "0.1", "0.2", ""], ["Cairo", "", "1180.50", ""],
                          ["", "", "", ""]]  # fmt: skip
    assert warnings == []


def test_pivot_counts_filled_cells_and_keeps_text_columns_in_order():
    notes = table(["who", "kind", "note"], ("a", "z", "x"), ("a", "b", ""), ("a", "z", "y"))
    found, _ = pivot_table(notes, {"rows": "who", "columns": "kind", "value": "note",
                                   "function": "count"})  # fmt: skip
    assert (found.columns, found.rows) == (["who", "z", "b"], [["a", "2", ""]])


def test_pivot_refuses_more_than_100_columns():
    wide = table(["r", "c", "v"], *[("x", str(n), "1") for n in range(101)])
    with pytest.raises(OperationError) as error:
        pivot_table(wide, {"rows": "r", "columns": "c", "value": "v"})
    assert (error.value.code, error.value.params) == (
        "PIVOT_TOO_MANY_COLUMNS", {"column": "c", "count": 101, "limit": 100})  # fmt: skip
