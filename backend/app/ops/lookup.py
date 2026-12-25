"""`lookup_columns` (operations v2 Step 2a): bring columns from a second table, like a VLOOKUP.

Many-to-one, so it never adds or drops a row. Keys match as trimmed text.
"""

from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.columns import fresh, require
from app.ops.lineage import combined
from app.ops.table import Table, within_cap

SHOWN = 20


def lookup_columns(
    table: Table, lookup: Table, params: dict[str, Any]
) -> tuple[Table, list[Issue]]:
    """`table` with `columns` of the matching `lookup` row; a row without a match warns."""
    key, names = params["key"], list(dict.fromkeys(params["columns"]))
    lookup_key = params.get("lookup_key") or key
    require(table, [key])
    require(lookup, [lookup_key, *names])
    fresh(table, names)
    within_cap(len(table.rows), len(table.columns) + len(names))
    fold = str.casefold if params.get("match") == "ignore_case" else str
    found = _index(lookup, lookup_key, fold)
    at, bring = table.column(key), [lookup.column(name) for name in names]
    rows, lineage, unmatched = [], [], []
    for row, source in zip(table.rows, table.lineage, strict=True):
        position = found.get(fold(row[at].strip()))
        if position is None:
            unmatched.append(row[at].strip())
            rows.append([*row, *("" for _ in names)])
            lineage.append(source)
        else:
            rows.append([*row, *(lookup.rows[position][i] for i in bring)])
            lineage.append(combined([source, lookup.lineage[position]]))
    warnings = [Issue(code="LOOKUP_UNMATCHED", path="table",
                      params={"column": key, "count": len(unmatched),
                              "keys": list(dict.fromkeys(unmatched))[:SHOWN]})]  # fmt: skip
    return Table([*table.columns, *names], rows, lineage), warnings if unmatched else []


def _index(lookup: Table, name: str, fold) -> dict[str, int]:
    """The row of each key. Picking one of two silently would hide a data problem, so it fails."""
    at, found, twice = lookup.column(name), {}, {}
    for position, row in enumerate(lookup.rows):
        key = fold(row[at].strip())
        if key and found.setdefault(key, position) != position:
            twice[row[at].strip()] = None
    if twice:
        raise OperationError("LOOKUP_KEY_DUPLICATED", column=name, count=len(twice),
                             keys=list(twice)[:SHOWN])  # fmt: skip
    return found
