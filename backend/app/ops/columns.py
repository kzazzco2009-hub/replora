"""Column operations (operations v2 Step 1): choose, split and merge columns. Rows never change."""

from typing import Any

from app.core.engine.executor import OperationError
from app.ops.table import Table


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
