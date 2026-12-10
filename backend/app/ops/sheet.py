"""What the spreadsheet adapters share (P14.2, P14.3): cell text, and rows to a `Table`.

Cells become the strings a CSV would hold (formats_design.md decision 2): plain decimals with no
exponent, ISO dates (with a time only when there is one), `TRUE` and `FALSE`, and `""` for empty.
The header is the first non-empty row. Values beyond the header widen the table under an empty
name rather than being dropped.
"""

import datetime as dt
from collections.abc import Iterable
from decimal import Decimal
from typing import Any

from app.core.engine.executor import OperationError
from app.ops.table import Table

MAX_LISTED = 20
"""How many cells or ranges a warning names; `count` gives the total."""


def cell_text(value: Any) -> str:
    match value:
        case None:
            return ""
        case bool():
            return "TRUE" if value else "FALSE"
        case float() if value.is_integer():
            return str(int(value))
        case float():
            return format(Decimal(repr(value)), "f")
        case dt.datetime() if value.time() == dt.time():
            return value.date().isoformat()
        case dt.datetime() | dt.time():
            return value.isoformat(timespec="seconds")
        case _:
            return str(value)


def build_table(rows: Iterable[tuple[int, list[str]]], source: dict[str, Any],
                sheet: str) -> Table:  # fmt: skip
    """`rows` are `(sheet row number, cell texts)`; empty rows are skipped."""
    kept = [(number, _trimmed(cells)) for number, cells in rows]
    kept = [(number, cells) for number, cells in kept if cells]
    if not kept:
        raise OperationError("SHEET_EMPTY", sheet=sheet)
    width = max(len(cells) for _, cells in kept)
    (_, header), *records = [(n, cells + [""] * (width - len(cells))) for n, cells in kept]
    columns = [name.strip() for name in header]
    duplicates = sorted({name for name in columns if columns.count(name) > 1})
    if duplicates:
        raise OperationError("SHEET_DUPLICATE_HEADER", columns=duplicates)
    lineage = [{**source, "sheet": sheet, "row": number} for number, _ in records]
    return Table(columns, [cells for _, cells in records], lineage)


def _trimmed(cells: list[str]) -> list[str]:
    end = len(cells)
    while end and not cells[end - 1]:
        end -= 1
    return cells[:end]


def listed(items: list[str]) -> list[str]:
    return items[:MAX_LISTED]
