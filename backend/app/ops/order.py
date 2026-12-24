"""`sort_rows` and `dedupe_rows` (operations v2 Step 1): reorder rows, or keep one per key.

Text keys are trimmed, NFC and casefolded (code point order; no locale collation in v1).
`numbers` read like `normalize`, `dates` take ISO. Empty and unreadable cells sort last in both
directions, and unreadable ones go to review (`SORT_UNREADABLE`).
"""

from typing import Any

from app.core.validation import Issue
from app.ops.columns import require
from app.ops.filter import read_iso, text
from app.ops.numbers import read_decimal
from app.ops.table import Table


def sort_rows(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """Sort by `by` in priority order. Stable: equal rows keep their order."""
    by, descending = params["by"], set(params.get("descending", []))
    numbers, dates = set(params.get("numbers", [])), set(params.get("dates", []))
    require(table, [*by, *descending, *numbers, *dates])
    order, warnings = list(range(len(table.rows))), []
    for name in reversed(by):
        read = read_decimal if name in numbers else read_iso if name in dates else text
        keys, unreadable = _keys(table, name, read, name in descending)
        order.sort(key=keys.__getitem__, reverse=name in descending)
        if unreadable:
            warnings.append(Issue(code="SORT_UNREADABLE", path="table",
                                  params={"column": name, "count": unreadable}))  # fmt: skip
    warnings.reverse()
    return _pick(table, order), warnings


def _keys(table: Table, name: str, read, descending: bool) -> tuple[list[tuple], int]:
    """One sort key per row: present cells first, then empty and unreadable ones, in order."""
    index, present, keys, unreadable = table.column(name), int(descending), [], 0
    for row in table.rows:
        try:
            value = read(row[index]) if row[index].strip() else None
        except ValueError:
            value, unreadable = None, unreadable + 1
        keys.append((present, value) if value is not None else (1 - present,))
    return keys, unreadable


def dedupe_rows(table: Table, params: dict[str, Any]) -> Table:
    """One row per key, in the original order. The kept row's lineage counts `duplicates`."""
    names = params.get("columns") or table.columns
    require(table, names)
    indexes = [table.column(name) for name in names]
    loose = params.get("match", "loose") == "loose"
    kept: dict[tuple, list[int]] = {}
    for position, row in enumerate(table.rows):
        key = tuple(text(row[i]) if loose else row[i] for i in indexes)
        kept.setdefault(key, []).append(position)
    pick = 0 if params.get("keep", "first") == "first" else -1
    chosen = sorted((positions[pick], len(positions) - 1) for positions in kept.values())
    lineage = [{**table.lineage[p], "duplicates": n} if n else table.lineage[p] for p, n in chosen]
    return Table(table.columns, [table.rows[p] for p, _ in chosen], lineage)


def _pick(table: Table, order: list[int]) -> Table:
    return Table(table.columns, [table.rows[i] for i in order], [table.lineage[i] for i in order])
