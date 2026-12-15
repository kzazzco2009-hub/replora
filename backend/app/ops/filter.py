"""`filter_rows` (operations v2 Step 1): keep the rows whose cell passes one test.

Text is compared trimmed, NFC and casefolded. `as: number` reads like `normalize` (`read_decimal`);
`as: date` takes ISO `YYYY-MM-DD`. A cell that can't be read never matches and goes to review;
a value that can't be read fails the step before any row is read.
"""

import operator
import unicodedata
from datetime import date
from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.columns import require
from app.ops.dates import ISO
from app.ops.numbers import read_decimal
from app.ops.table import Table

ORDER = {"greater": operator.gt, "greater_or_equal": operator.ge, "less": operator.lt,
         "less_or_equal": operator.le, "equals": operator.eq,
         "not_equals": operator.ne}  # fmt: skip
TEXT_ONLY = {"contains": operator.contains, "starts_with": str.startswith,
             "ends_with": str.endswith}  # fmt: skip
SHOWN = 20


def text(cell: str) -> str:
    return unicodedata.normalize("NFC", cell.strip()).casefold()


def reader(kind: str):
    """The cell reader for `as`: a value, None when empty, `ValueError` when unreadable."""
    if kind == "number":
        return read_decimal
    if kind == "date":
        return read_iso
    return text


def read_iso(cell: str) -> date | None:
    cell = cell.strip()
    if not cell:
        return None
    if not ISO.fullmatch(cell):
        raise ValueError(f"not an ISO date: {cell!r}")
    return date.fromisoformat(cell)


def value_of(read, raw: Any):
    try:
        value = read(raw) if isinstance(raw, str) else None
    except ValueError:
        value = None
    if value is None:
        raise OperationError("FILTER_VALUE_INVALID")
    return value


def matcher(params: dict[str, Any]):
    """`(read, test)`: `test(cell value)` says whether the row is kept."""
    read, name = reader(params.get("as", "text")), params["test"]
    if name == "empty":
        return text, lambda cell: cell == ""
    if name == "not_empty":
        return text, lambda cell: cell != ""
    if name == "one_of":
        wanted = {value_of(read, raw) for raw in params.get("values") or [None]}
        return read, lambda cell: cell in wanted
    low = value_of(read, params.get("value"))
    if name == "between":
        high = value_of(read, params.get("upper"))
        return read, lambda cell: low <= cell <= high
    if name.startswith("not_") and name[4:] in TEXT_ONLY:
        return text, lambda cell: not TEXT_ONLY[name[4:]](cell, text(params["value"]))
    if name in TEXT_ONLY:
        return text, lambda cell: TEXT_ONLY[name](cell, text(params["value"]))
    return read, lambda cell: ORDER[name](cell, low)


def filter_rows(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """Keep the rows that pass; an unreadable cell warns `FILTER_UNREADABLE` (row positions)."""
    require(table, [params["column"]])
    read, test = matcher(params)
    index, rows, lineage, unreadable = table.column(params["column"]), [], [], []
    for position, (row, source) in enumerate(zip(table.rows, table.lineage, strict=True), 1):
        try:
            cell = read(row[index])
        except ValueError:
            unreadable.append(position)
            continue
        if cell is not None and test(cell):
            rows.append(row)
            lineage.append(source)
    warnings = [Issue(code="FILTER_UNREADABLE", path="table",
                      params={"column": params["column"], "count": len(unreadable),
                              "rows": unreadable[:SHOWN]})] if unreadable else []  # fmt: skip
    return Table(table.columns, rows, lineage), warnings
