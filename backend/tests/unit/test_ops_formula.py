"""Operations v2 Step 2b: the formula language and `compute_column`."""

import ast
import time
from pathlib import Path

import pytest

from app.core.engine.executor import OperationError
from app.ops import formula as module
from app.ops.compute import compute_column
from app.ops.formula import MAX_LENGTH, FormulaError, is_formula, parse
from app.ops.table import Table

ROW = {"price": "1,200.50", "cost": "٩٠٠", "zero": "0", "name": " Mona ", "empty": "",
       "from": "2026-01-30", "to": "2026-03-05", "a]b": "7", "neg": "(20)"}  # fmt: skip


@pytest.mark.parametrize(("source", "cell"), [
    ("[price] * 1.14", "1368.57"), ("[price] * 14%", "168.07"),
    ("0.1 + 0.2", "0.3"), ("1 / 3", "0.3333333333"), ("2 + 3 * 4 - 1", "13"),
    ("10 - 3 - 2", "5"), ("(2 + 3) * 4", "20"), ("-[neg] * 2", "40"), ("- -3", "3"),
    ("round(([price] - [cost]) / [price], 2)", "0.25"), ("round(2.5, 0)", "3"),
    ("round(-2.5, 0)", "-3"), ("0 * -1", "0"), ("abs([neg])", "20"), ("1000 * 1000", "1000000"),
    ("days([from], [to])", "34"), ("days([to], [from])", "-34"),
    ('if(days([from], [to]) > 30, "late", "")', "late"),
    ('IF([price] >= 1200.5 AND NOT [cost] > 900, "yes", "no")', "yes"),
    ('if([name] = "Mona", [price], 0)', "1200.5"), ('if([name] <> "mona", [name], "x")', " Mona "),
    ('if([zero] = 0, "none", "some")', "none"), ('if([price] > 999, "big", "small")', "big"),
    ('if([zero] = 0 or 1 / [zero] > 1, "ok", "")', "ok"),
    ("[a]]b] + 1", "8"), ('"say ""hi"""', 'say "hi"'), ("[name]", " Mona "),
    ("[empty] + 1", ""), ('if([empty] > 1, "a", "b")', ""), ('if([empty] = "", "a", "b")', "a"),
])  # fmt: skip
def test_a_formula_gives_its_cell(source, cell):
    assert parse(source).value(ROW) == cell


@pytest.mark.parametrize("source", [
    "", "  ", "1 +", "* 2", "(1", "1)", "1 2", "[price", "[]", '"open', "price * 2", "1; 2",
    "[price] > 1", "not 1", "1 and 2", '"a" + 1', '-"a"', 'if(1, 2, 3)', 'if([a] > 1, "x", 2)',
    "if([a] > 1, 2)", "round(1)", "round(1, [a])", "round(1, 11)", "round(1, 0.5)", "round(1, -1)",
    "abs()", "days(1, 2)", "1 < 2 < 3", "([a] > 1) + 1", "2 ** 3", "2 ^ 3", "7 // 2", "1e9",
])  # fmt: skip
def test_a_broken_formula_is_refused(source):
    with pytest.raises(FormulaError):
        parse(source)
    assert not is_formula(source)


@pytest.mark.parametrize("source", [
    '__import__("os")', "().__class__", "open(1)", "lambda: 1", "eval(1)",
    "price.real", "{1}", "a = 1", "x := 1", "exec(1)", "globals()", "\\x41", "`ls`", "$(ls)",
    "_round(1, 2)", "f(1)", "1if 1 else 2", "@a", "#", "\x00",
])  # fmt: skip
def test_code_is_not_a_formula(source):
    with pytest.raises(FormulaError):
        parse(source)


def test_the_module_never_runs_text_as_code():
    """The security review's rule, kept by a test: no way from a formula to Python."""
    tree = ast.parse(Path(module.__file__).read_text("utf-8"))
    names = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
    assert not names & {"eval", "exec", "compile", "__import__", "getattr", "globals", "open"}


@pytest.mark.parametrize("source", [
    "(" * 400 + "1", "-" * 499 + "1", "not " * 120 + "1", "1" + "+1" * 249, "abs(" * 100 + "1",
    "[" * 500, '"' * 499, "1" * 501, "[" + "]]" * 249, " " * 499 + "+",
])  # fmt: skip
def test_a_huge_formula_is_refused_quickly(source):
    started = time.perf_counter()
    assert not is_formula(source)
    assert time.perf_counter() - started < 0.5


def test_a_number_can_never_grow_without_limit():
    """The exponent limit stops a long product, and a cell keeps all its digits or is refused."""
    source = "*".join(["[n]"] * 30)
    assert len(source) < MAX_LENGTH
    with pytest.raises(ArithmeticError):
        parse(source).value({"n": "9" * 34})
    assert parse("[n] * 1").value({"n": "9" * 34}) == "9" * 34
    with pytest.raises(ValueError, match="digits"):
        parse("[n] * 1").value({"n": "9" * 35})


def table(*rows):
    return Table(["n", "d"], [list(r) for r in rows], [{"row": i} for i in range(len(rows))])


def test_a_row_that_does_not_fit_is_empty_and_goes_to_review():
    params = {"into": "half", "formula": "[d] / [n]"}
    found, warnings = compute_column(table(("2", "1"), ("0", "1"), ("x", "1"), ("", "1")), params)
    assert found.columns == ["n", "d", "half"]
    assert [row[2] for row in found.rows] == ["0.5", "", "", ""]
    assert [(w.code, w.params) for w in warnings] == [
        ("FORMULA_UNREADABLE", {"column": "half", "count": 2, "rows": [2, 3]})]  # fmt: skip
    assert [source["row"] for source in found.lineage] == [0, 1, 2, 3]


@pytest.mark.parametrize(("params", "code"), [
    ({"into": "x", "formula": "[nope]"}, "COLUMN_MISSING"),
    ({"into": "d", "formula": "[n]"}, "COLUMN_EXISTS"),
])  # fmt: skip
def test_a_wrong_column_fails_with_its_code(params, code):
    with pytest.raises(OperationError) as error:
        compute_column(table(("1", "2")), params)
    assert error.value.code == code
