"""What a file may tell the AI planner (P12.2, S-72): metadata, and sample rows only by consent.

A file with no header row would send its first row of data as column names, so a header that
reads like data is refused. This can't catch a row of plain words.
"""

from typing import Literal

from app.core.model import ContractModel
from app.core.planner.template import FileFormat
from app.ops.dates import read_dates
from app.ops.facts import MAX_LABEL, SCAN_COLUMNS, facts_of, read_table
from app.ops.numbers import read_decimal

MAX_SAMPLE_ROWS = 5
MAX_CELL = 200


class HeaderLooksLikeData(ValueError):
    """A column name is a number, a date or an email, so it may be a value."""


class SharedColumn(ContractModel):
    name: str
    kind: Literal["text", "number", "date"]


class SharedFile(ContractModel):
    """Everything about one file that may leave for the AI planner."""

    label: str
    format: FileFormat
    reads: Literal["table", "text", "scan"]
    """As the template planner reads it: a table, a document's text lines, or a scan for OCR."""
    columns: list[SharedColumn]
    row_count: int | None
    """None for a scan: a draft never runs OCR (ops_step2_design.md decision 1)."""
    sample_rows: list[list[str]] = []


def shared_file(label: str, format_: FileFormat, content: bytes,
                share_samples: bool) -> SharedFile:  # fmt: skip
    """The shareable view of a file, from the table a workflow starts from. An unreadable file
    raises its `OperationError`. A document's text lines are its rows; a scan has none yet."""
    read = read_table(format_, content)
    if read is None:
        columns = [SharedColumn(name=c.name, kind=c.kind) for c in SCAN_COLUMNS]
        return SharedFile(label=label[:MAX_LABEL], format=format_, reads="scan", columns=columns,
                          row_count=None)  # fmt: skip
    table, reads = read
    if reads == "table" and any(_looks_like_data(name) for name in table.columns):
        raise HeaderLooksLikeData
    facts = facts_of(label, format_, table, reads)
    sample = table.rows[:MAX_SAMPLE_ROWS] if share_samples else []
    return SharedFile(
        label=facts.label, format=format_, reads=reads, row_count=len(table.rows),
        columns=[SharedColumn(name=c.name, kind=c.kind) for c in facts.columns],
        sample_rows=[[cell[:MAX_CELL] for cell in row] for row in sample],
    )  # fmt: skip


def _looks_like_data(name: str) -> bool:
    if "@" in name:
        return True
    for read in (read_decimal, lambda value: read_dates([value])):
        try:
            read(name)
        except ValueError:
            continue
        return bool(name.strip())
    return False
