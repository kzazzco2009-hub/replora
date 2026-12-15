"""Operations v2 Step 1, code PR (a): `select_columns` and `clean_text` (#473 §3, §6)."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.clean import clean_text
from app.ops.columns import select_columns
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table

LINEAGE = [{"file": "a.csv", "row": 2}, {"file": "a.csv", "row": 3}]


def table(columns, *rows) -> Table:
    return Table(list(columns), [list(r) for r in rows], LINEAGE[: len(rows)])


PEOPLE = table(["id", "name", "phone"], ["1", "Ali", "010"], ["2", "Mona", "011"])


def test_keep_takes_the_columns_in_the_order_listed():
    kept = select_columns(PEOPLE, {"columns": ["phone", "id"]})
    assert kept.columns == ["phone", "id"]
    assert kept.rows == [["010", "1"], ["011", "2"]]
    assert kept.lineage == PEOPLE.lineage


def test_drop_removes_the_columns_and_keeps_the_others_in_place():
    dropped = select_columns(PEOPLE, {"columns": ["name"], "mode": "drop"})
    assert dropped.columns == ["id", "phone"]
    assert dropped.rows == [["1", "010"], ["2", "011"]]


def test_a_column_named_twice_is_kept_once():
    assert select_columns(PEOPLE, {"columns": ["id", "id"]}).columns == ["id"]


def test_a_missing_column_fails():
    with pytest.raises(OperationError) as error:
        select_columns(PEOPLE, {"columns": ["email"]})
    assert (error.value.code, error.value.params) == ("COLUMN_MISSING", {"column": "email"})


def test_dropping_every_column_fails():
    with pytest.raises(OperationError) as error:
        select_columns(PEOPLE, {"columns": ["id", "name", "phone"], "mode": "drop"})
    assert error.value.code == "COLUMNS_NONE_LEFT"


def clean(cell: str, **options) -> str:
    cleaned, _ = clean_text(table(["c"], [cell]), {"columns": ["c"], **options})
    return cleaned.rows[0][0]


def test_by_default_spaces_are_tidied_and_invisible_characters_removed():
    assert clean("  Ali \t  Hassan  ") == "Ali Hassan"
    assert clean("‏محمد​ ‪Ali‬﻿") == "محمد Ali"


def test_spaces_and_invisible_can_be_left_alone():
    assert clean(" a  b ", spaces=False) == " a  b "
    assert clean("a​b", invisible=False) == "a​b"


def test_case_digits_and_arabic_marks():
    assert clean("Ali", case="upper") == "ALI"
    assert clean("ALI", case="lower") == "ali"
    assert clean("٠١٢٣٤٥٦٧٨٩ ۴۵۶", digits="latin") == "0123456789 456"
    assert clean("مُحَمَّـــد", arabic_marks=True) == "محمد"
    assert clean("مُحَمَّـــد") == "مُحَمَّـــد"


def test_fold_unifies_arabic_letter_forms_for_matching():
    assert clean("أحمد إبراهيم آمال ٱلله", arabic_letters="fold") == "احمد ابراهيم امال الله"
    assert clean("مصطفى فاطمة مؤمن هيئة", arabic_letters="fold") == "مصطفي فاطمه مومن هييه"


def test_only_the_named_columns_change_and_rows_stay():
    data = table(["a", "b"], [" x ", " y "], [" z ", " w "])
    cleaned, warnings = clean_text(data, {"columns": ["a"]})
    assert cleaned.rows == [["x", " y "], ["z", " w "]]
    assert cleaned.lineage == data.lineage
    assert warnings == []


def test_a_cell_emptied_by_cleaning_goes_to_review():
    data = table(["a"], ["​ ‏"], [""], ["x"])
    cleaned, warnings = clean_text(data, {"columns": ["a"]})
    assert cleaned.rows == [[""], [""], ["x"]]
    found = [(w.code, w.params) for w in warnings]
    assert found == [("CLEAN_EMPTIED", {"column": "a", "count": 1})]


def test_clean_fails_on_a_missing_column():
    with pytest.raises(OperationError) as error:
        clean_text(PEOPLE, {"columns": ["email"]})
    assert error.value.code == "COLUMN_MISSING"


@pytest.mark.parametrize("op", ["select_columns", "clean_text"])
def test_the_handlers_are_registered_and_stamp_the_lineage(op):
    assert REGISTRY.get(op, 1).params_schema["required"] == ["columns"]
    result = HANDLERS[op, 1]({"table": PEOPLE.to_data()}, {"columns": ["id"]})
    out = Table.from_data(result.outputs["table"])
    assert [row["ops"] for row in out.lineage] == [[f"{op}@1"], [f"{op}@1"]]
