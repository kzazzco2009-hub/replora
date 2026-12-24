"""Operations v2 Step 1, code PR (c): `sort_rows` and `dedupe_rows` (#473 §4, §5)."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.order import dedupe_rows, sort_rows
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table


def table(columns, *rows) -> Table:
    lineage = [{"file": "a.csv", "row": i + 2} for i in range(len(rows))]
    return Table(list(columns), [list(r) for r in rows], lineage)


def first(data: Table) -> list[str]:
    return [row[0] for row in data.rows]


def test_text_sorts_ignoring_case_and_is_stable():
    data = table(["k", "n"], ["b", "1"], ["A", "2"], ["a", "3"], ["", "4"], ["أحمد", "5"])
    out, warnings = sort_rows(data, {"by": ["k"]})
    assert out.rows == [["A", "2"], ["a", "3"], ["b", "1"], ["أحمد", "5"], ["", "4"]]
    assert [s["row"] for s in out.lineage] == [3, 4, 2, 6, 5]
    assert warnings == []


def test_numbers_read_both_separator_styles_and_unreadable_go_last_with_a_warning():
    data = table(["v"], ["1.234,50"], ["n/a"], ["٩"], [""], ["1,000.25"], ["(5)"])
    out, warnings = sort_rows(data, {"by": ["v"], "numbers": ["v"]})
    assert first(out) == ["(5)", "٩", "1,000.25", "1.234,50", "n/a", ""]
    out, _ = sort_rows(data, {"by": ["v"], "numbers": ["v"], "descending": ["v"]})
    assert first(out) == ["1.234,50", "1,000.25", "٩", "(5)", "n/a", ""]
    assert [(w.code, w.params) for w in warnings] == [
        ("SORT_UNREADABLE", {"column": "v", "count": 1})
    ]


def test_dates_and_several_keys_in_priority_order():
    data = table(["d", "name"], ["2026-02-01", "b"], ["2026-01-15", "z"], ["2026-02-01", "a"],
                 ["15/01/2026", "c"])  # fmt: skip
    out, warnings = sort_rows(data, {"by": ["d", "name"], "dates": ["d"], "descending": ["d"]})
    assert out.rows == [["2026-02-01", "a"], ["2026-02-01", "b"], ["2026-01-15", "z"],
                        ["15/01/2026", "c"]]  # fmt: skip
    assert warnings[0].params == {"column": "d", "count": 1}


@pytest.mark.parametrize("params", [{"by": ["x"]}, {"by": ["v"], "numbers": ["x"]},
                                    {"by": ["v"], "descending": ["x"]}])  # fmt: skip
def test_sort_fails_on_a_missing_column(params):
    with pytest.raises(OperationError) as error:
        sort_rows(table(["v"], ["1"]), params)
    assert (error.value.code, error.value.params) == ("COLUMN_MISSING", {"column": "x"})


PEOPLE = table(["name", "city"], ["Ali ", "Cairo"], ["ali", "cairo"], ["Mona", "Giza"],
               ["Ali", "Giza"], ["mona", "Giza"])  # fmt: skip


def test_loose_whole_row_dedupe_keeps_the_first_in_place_and_counts_duplicates():
    out = dedupe_rows(PEOPLE, {})
    assert out.rows == [["Ali ", "Cairo"], ["Mona", "Giza"], ["Ali", "Giza"]]
    assert [s.get("duplicates") for s in out.lineage] == [1, 1, None]


def test_dedupe_on_columns_keeping_the_last():
    out = dedupe_rows(PEOPLE, {"columns": ["name"], "keep": "last"})
    assert out.rows == [["Ali", "Giza"], ["mona", "Giza"]]
    assert [(s["row"], s["duplicates"]) for s in out.lineage] == [(5, 2), (6, 1)]


def test_exact_match_keeps_case_and_space_differences():
    assert len(dedupe_rows(PEOPLE, {"columns": ["name"], "match": "exact"}).rows) == 5


def test_dedupe_fails_on_a_missing_column_and_keeps_an_empty_table():
    with pytest.raises(OperationError) as error:
        dedupe_rows(PEOPLE, {"columns": ["email"]})
    assert error.value.code == "COLUMN_MISSING"
    assert dedupe_rows(table(["a"]), {}).rows == []


@pytest.mark.parametrize(("op", "params", "required"), [
    ("sort_rows", {"by": ["name"]}, ["by"]), ("dedupe_rows", {}, []),
])  # fmt: skip
def test_the_handlers_are_registered_and_stamp_the_lineage(op, params, required):
    assert REGISTRY.get(op, 1).params_schema["required"] == required
    out = Table.from_data(HANDLERS[op, 1]({"table": PEOPLE.to_data()}, params).outputs["table"])
    assert all(source["ops"] == [f"{op}@1"] for source in out.lineage)
