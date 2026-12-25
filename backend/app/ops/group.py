"""`group_rows` and `pivot_table` (operations v2 Step 2a): totals per group.

Arithmetic is exact `Decimal`. Dates are ISO, as in `filter_rows` and `sort_rows`, so `normalize`
comes first when they aren't. A cell that can't be read is left out and goes to review.
"""

import decimal
from collections.abc import Callable
from decimal import Decimal
from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.columns import fresh, require
from app.ops.filter import read_iso
from app.ops.lineage import combined
from app.ops.numbers import read_decimal
from app.ops.table import Table, within_cap

EXACT = decimal.Context(prec=60, rounding=decimal.ROUND_HALF_EVEN)
PERIODS = {"day": 10, "month": 7, "year": 4}
"""How much of `YYYY-MM-DD` names the period."""
AVERAGE_PLACES = Decimal("0.0001")
MAX_PIVOT_COLUMNS = 100
SHOWN = 20
EMPTY = "(empty)"


def _sum(values: list[Decimal]) -> Decimal:
    total = Decimal(0)
    for value in values:
        total = EXACT.add(total, value)
    return total


def _average(values: list[Decimal]) -> Decimal:
    average = EXACT.divide(_sum(values), Decimal(len(values)))
    return average.quantize(AVERAGE_PLACES, context=EXACT).normalize(EXACT)


FUNCTIONS: dict[str, Callable[[list[Decimal]], Decimal]] = {
    "sum": _sum, "average": _average, "min": min, "max": max,
}  # fmt: skip


def _figure(function: str, values: list[Decimal]) -> str:
    """Plain digits, or empty when the group has no number at all."""
    return format(FUNCTIONS[function](values), "f") if values else ""


class Reader:
    """Reads cells of one table and remembers, per column, the rows it couldn't read."""

    def __init__(self, table: Table):
        self.table, self.unreadable = table, {}

    def column(self, name: str, read: Callable) -> list[Any]:
        at, values = self.table.column(name), []
        for position, row in enumerate(self.table.rows, 1):
            try:
                values.append(read(row[at]))
            except ValueError:
                self.unreadable.setdefault(name, []).append(position)
                values.append(None)
        return values

    def periods(self, name: str, period: str) -> list[str]:
        return ["" if day is None else day.isoformat()[: PERIODS[period]]
                for day in self.column(name, read_iso)]  # fmt: skip

    def warnings(self) -> list[Issue]:
        return [Issue(code="GROUP_UNREADABLE", path="table",
                      params={"column": name, "count": len(rows), "rows": rows[:SHOWN]})
                for name, rows in self.unreadable.items()]  # fmt: skip


def group_rows(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """One row per group, in the order the groups first appear.

    `period_column` groups by its day, month or year; it may be one of `by` or come on top.
    """
    period_column, period = params.get("period_column"), params.get("period", "month")
    by = [name for name in dict.fromkeys(params["by"]) if name != period_column]
    figures = [(name, function) for function in FUNCTIONS
               for name in dict.fromkeys(params.get(function, []))]  # fmt: skip
    require(table, [*by, *([period_column] if period_column else []), *(n for n, _ in figures)])
    reader, columns = Reader(table), list(by)
    keys = [[row[table.column(name)].strip() for name in by] for row in table.rows]
    if period_column:
        columns.append(f"{period_column} ({period})")
        for key, value in zip(keys, reader.periods(period_column, period), strict=True):
            key.append(value)
    counted = params.get("count", True)
    columns += [*(["count"] if counted else []), *(f"{name} ({f})" for name, f in figures)]
    fresh(Table([], []), columns)
    groups: dict[tuple, list[int]] = {}
    for position, key in enumerate(keys):
        groups.setdefault(tuple(key), []).append(position)
    within_cap(len(groups), len(columns))
    numbers = {name: reader.column(name, read_decimal) for name, _ in figures}
    rows = [[*key, *([str(len(positions))] if counted else []),
             *(_figure(f, _present(numbers[name], positions)) for name, f in figures)]
            for key, positions in groups.items()]  # fmt: skip
    return Table(columns, rows, _lineage(table, groups.values())), reader.warnings()


def pivot_table(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """One row per `rows` value, one column per `columns` value; a pair with no rows is empty."""
    by, across, value = params["rows"], params["columns"], params["value"]
    require(table, [by, across, value])
    period, function = params.get("period", "none"), params.get("function", "sum")
    reader = Reader(table)
    if period == "none":
        at = table.column(across)
        heads = [row[at].strip() for row in table.rows]
        names = list(dict.fromkeys(heads))
    else:
        heads = reader.periods(across, period)
        names = sorted(set(heads), key=lambda name: (name == "", name))
    if len(names) > MAX_PIVOT_COLUMNS:
        raise OperationError("PIVOT_TOO_MANY_COLUMNS", column=across, count=len(names),
                             limit=MAX_PIVOT_COLUMNS)  # fmt: skip
    columns = [by, *(name or EMPTY for name in names)]
    fresh(Table([], []), columns)
    groups: dict[str, dict[str, list[int]]] = {}
    at = table.column(by)
    for position, (row, head) in enumerate(zip(table.rows, heads, strict=True)):
        groups.setdefault(row[at].strip(), {}).setdefault(head, []).append(position)
    within_cap(len(groups), len(columns))
    if function == "count":
        numbers = [cell or None for cell in reader.column(value, str.strip)]
    else:
        numbers = reader.column(value, read_decimal)

    def cell(positions: list[int]) -> str:
        found = _present(numbers, positions)
        if function == "count":
            return str(len(found)) if found else ""
        return _figure(function, found)

    rows = [[key, *(cell(cells.get(name, [])) for name in names)] for key, cells in groups.items()]
    positions = [sorted(p for cell_ in cells.values() for p in cell_) for cells in groups.values()]
    return Table(columns, rows, _lineage(table, positions)), reader.warnings()


def _present(values: list[Any], positions: list[int]) -> list[Any]:
    return [values[p] for p in positions if values[p] is not None]


def _lineage(table: Table, groups) -> list[dict[str, Any]]:
    return [combined([table.lineage[p] for p in positions]) for positions in groups]
