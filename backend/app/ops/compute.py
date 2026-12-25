"""`compute_column` (operations v2 Step 2b): a new last column from a formula over each row."""

from typing import Any

from app.core.validation import Issue
from app.ops.columns import fresh, require
from app.ops.formula import parse
from app.ops.table import Table, within_cap

SHOWN = 20


def compute_column(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """A row the formula can't be worked out for keeps an empty cell and goes to review."""
    formula, into = parse(params["formula"]), params["into"]
    require(table, formula.columns)
    fresh(table, [into])
    within_cap(len(table.rows), len(table.columns) + 1)
    places = {name: table.column(name) for name in formula.columns}
    rows, unreadable = [], []
    for position, row in enumerate(table.rows, 1):
        try:
            cell = formula.value({name: row[at] for name, at in places.items()})
        except ValueError, ArithmeticError:
            unreadable.append(position)
            cell = ""
        rows.append([*row, cell])
    warnings = [Issue(code="FORMULA_UNREADABLE", path="table",
                      params={"column": into, "count": len(unreadable),
                              "rows": unreadable[:SHOWN]})]  # fmt: skip
    return Table([*table.columns, into], rows, table.lineage), warnings if unreadable else []
