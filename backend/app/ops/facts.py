"""File facts for the TemplatePlanner (P8.1): column names, kinds and uniqueness, never rows."""

from typing import Literal

from app.core.planner.template import Column, FileFacts, FileFormat
from app.ops.csv_adapter import parse_csv
from app.ops.dates import read_dates
from app.ops.json_adapter import parse_json
from app.ops.numbers import read_decimal
from app.ops.txt_adapter import parse_txt
from app.ops.xls_adapter import parse_xls
from app.ops.xlsx_adapter import parse_xlsx
from app.ops.xml_adapter import parse_xml

PARSERS = {
    "csv": parse_csv,
    "json": parse_json,
    "txt": parse_txt,
    "xlsx": parse_xlsx,
    "xls": parse_xls,
    "xml": parse_xml,
}
MAX_LABEL = 100
"""A file name can be 255 characters; a label in a plan can't."""


def file_facts(label: str, format_: FileFormat, content: bytes) -> FileFacts:
    """Parse the file with its P7 adapter. An unreadable file raises its `OperationError`."""
    table, _ = PARSERS[format_](content, {})
    columns = []
    for index, name in enumerate(table.columns):
        values = [row[index] for row in table.rows if row[index].strip()]
        columns.append(Column(name=name, kind=_kind(values),
                              unique=bool(values) and len(set(values)) == len(values)))  # fmt: skip
    return FileFacts(label=label[:MAX_LABEL], format=format_, columns=columns)


def _kind(values: list[str]) -> Literal["text", "number", "date"]:
    if not values:
        return "text"
    for kind, read in (("number", lambda: [read_decimal(v) for v in values]),
                       ("date", lambda: read_dates(values))):  # fmt: skip
        try:
            read()
        except ValueError:
            continue
        return kind
    return "text"
