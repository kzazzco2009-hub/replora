"""Column operations (operations v2 Step 1): choose, split and merge columns. Rows never change."""

from typing import Any

from app.core.engine.executor import OperationError
from app.ops.table import Table, within_cap


def require(table: Table, names: list[str]) -> None:
    """Fail as `COLUMN_MISSING` on the first name the table doesn't have."""
    for name in names:
        if name not in table.columns:
            raise OperationError("COLUMN_MISSING", column=name)


def select_columns(table: Table, params: dict[str, Any]) -> Table:
    """Keep the listed columns in that order, or drop them (`mode: drop`)."""
    names = list(dict.fromkeys(params["columns"]))
    require(table, names)
    if params.get("mode", "keep") == "drop":
        names = [name for name in table.columns if name not in names]
    if not names:
        raise OperationError("COLUMNS_NONE_LEFT")
    indexes = [table.column(name) for name in names]
    return Table(names, [[row[i] for i in indexes] for row in table.rows], table.lineage)


def fresh(table: Table, names: list[str], free: tuple[str, ...] = ()) -> None:
    """Fail as `COLUMN_EXISTS` on a new name that is taken (or given twice)."""
    taken = [name for name in table.columns if name not in free]
    for i, name in enumerate(names):
        if name in taken or name in names[:i]:
            raise OperationError("COLUMN_EXISTS", column=name)


def split_column(table: Table, params: dict[str, Any]) -> Table:
    """Split one column into `into`, at most `len(into) - 1` times, so nothing is lost.

    `from: start` leaves the rest in the last column; `from: end` splits from the end, leaves
    the rest in the first, and lines short cells up at the end. A space splits on any run of
    spaces.
    """
    name, into, separator = params["column"], params["into"], params["separator"]
    require(table, [name])
    fresh(table, into)
    index, cuts, from_end = table.column(name), len(into) - 1, params.get("from") == "end"
    sep = None if separator == " " else separator

    def parts(cell: str) -> list[str]:
        cell = cell.strip() if sep is None else cell
        found = (cell.rsplit(sep, cuts) if from_end else cell.split(sep, cuts)) if cell else []
        pad = [""] * (len(into) - len(found))
        return pad + found if from_end else found + pad

    keep = params.get("keep_original", False)
    at = index + 1 if keep else index
    columns = table.columns[:at] + into + table.columns[index + 1 :]
    within_cap(len(table.rows), len(columns))
    rows = [row[:at] + parts(row[index]) + row[index + 1 :] for row in table.rows]
    return Table(columns, rows, table.lineage)


def merge_columns(table: Table, params: dict[str, Any]) -> Table:
    """Join `columns` into `into` with `separator`; empty cells are skipped by default."""
    names, into = params["columns"], params["into"]
    require(table, names)
    keep = params.get("keep_originals", False)
    fresh(table, [into], free=() if keep else tuple(names))
    indexes = [table.column(name) for name in names]
    separator, skip = params.get("separator", " "), params.get("skip_empty", True)

    def joined(row: list[str]) -> str:
        return separator.join(row[i] for i in indexes if not skip or row[i].strip())

    if keep:
        at = max(indexes) + 1
        columns = table.columns[:at] + [into] + table.columns[at:]
        rows = [row[:at] + [joined(row)] + row[at:] for row in table.rows]
    else:
        first, gone = min(indexes), set(indexes)
        columns = [into if i == first else c for i, c in enumerate(table.columns)
                   if i == first or i not in gone]  # fmt: skip
        rows = [[joined(row) if i == first else cell for i, cell in enumerate(row)
                 if i == first or i not in gone] for row in table.rows]  # fmt: skip
    return Table(columns, rows, table.lineage)
