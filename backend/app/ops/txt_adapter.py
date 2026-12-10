"""The TXT adapter (P14.1): plain text to a `Table`, one row per line or delimited columns.

`lines` mode gives one column `line`; every line ending (`\r\n`, `\r`, `\n`) ends a line, and blank
lines are kept, so nothing is dropped. `delimited` mode reads the text as CSV with the given
delimiter (sniffed among `,` `;` and tab when left out), with the CSV rules and warnings.
"""

from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.csv_adapter import decode, parse_csv
from app.ops.table import Table


def parse_txt(data: bytes, source: dict[str, Any], mode: str = "lines",
              delimiter: str | None = None) -> tuple[Table, list[Issue]]:  # fmt: skip
    text = decode(data)
    if not text.strip():
        raise OperationError("TXT_EMPTY")
    if mode == "delimited":
        return parse_csv(data, source, delimiter)
    lines = text.splitlines()
    lineage = [{**source, "line": number} for number in range(1, len(lines) + 1)]
    return Table(["line"], [[line] for line in lines], lineage), []
