"""File facts for the TemplatePlanner (P8.1): column names, kinds and uniqueness, never rows."""

from typing import Literal

from app.core.engine.executor import OperationError
from app.core.planner.template import Column, FileFacts, FileFormat
from app.ops.csv_adapter import parse_csv
from app.ops.dates import read_dates
from app.ops.document import lines_of, table_of
from app.ops.docx_adapter import parse_docx
from app.ops.json_adapter import parse_json
from app.ops.numbers import read_decimal
from app.ops.pdf_adapter import parse_pdf
from app.ops.pptx_adapter import parse_pptx
from app.ops.presentation import text_document
from app.ops.table import Table
from app.ops.txt_adapter import parse_txt
from app.ops.xls_adapter import parse_xls
from app.ops.xlsx_adapter import parse_xlsx
from app.ops.xml_adapter import parse_xml
from app.ops.zip_tables import append_zip_tables

PARSERS = {
    "csv": parse_csv,
    "json": parse_json,
    "txt": parse_txt,
    "xlsx": parse_xlsx,
    "xls": parse_xls,
    "xml": parse_xml,
    "pdf": parse_pdf,
    "docx": parse_docx,
    "pptx": parse_pptx,
}
IMAGES = ("png", "jpg", "webp")
FORMATS = frozenset([*PARSERS, *IMAGES, "zip"])
SCAN_COLUMNS = [
    Column(name="page", kind="number"),
    Column(name="line", kind="number"),
    Column(name="text", kind="text"),
    Column(name="confidence", kind="number"),
]
"""What OCR gives (ocr_design.md decision 6). A draft never runs OCR: it is too slow there."""
Reads = Literal["table", "text"]
MAX_LABEL = 100
"""A file name can be 255 characters; a label in a plan can't."""


def file_facts(label: str, format_: FileFormat, content: bytes) -> FileFacts:
    """Parse the file with its adapter. An unreadable file raises its `OperationError`.

    An image, or a PDF without a text layer, gives the columns OCR will give (`reads` is `scan`).
    """
    read = read_table(format_, content)
    if read is None:
        return FileFacts(label=label[:MAX_LABEL], format=format_, columns=SCAN_COLUMNS,
                         reads="scan")  # fmt: skip
    return facts_of(label, format_, *read)


def read_table(format_: FileFormat, content: bytes) -> tuple[Table, Reads] | None:
    """The table a workflow starts from, or None for a scan, which only OCR reads.

    A DOCX or PPTX gives its first table, or, without one, its text lines (`reads` says which, so
    the planner picks the matching chain). A PDF gives its text lines; an image, or a PDF without
    a text layer, is a scan. A ZIP gives its table members appended, as a run's first step does
    (ops_step2_design.md decision 2); one that can't be one table raises that step's code.
    """
    if format_ in IMAGES:
        return None
    if format_ == "zip":
        return append_zip_tables(content, {}, {})[0], "table"
    try:
        parsed, _ = PARSERS[format_](content, {})
    except OperationError as error:
        if error.code != "PDF_NEEDS_OCR":
            raise
        return None
    return _table(format_, parsed)


def facts_of(label: str, format_: FileFormat, table: Table, reads: Reads) -> FileFacts:
    """Column names, kinds and uniqueness; never the rows."""
    columns = []
    for index, name in enumerate(table.columns):
        values = [row[index] for row in table.rows if row[index].strip()]
        columns.append(Column(name=name, kind=_kind(values),
                              unique=bool(values) and len(set(values)) == len(values)))  # fmt: skip
    return FileFacts(label=label[:MAX_LABEL], format=format_, columns=columns, reads=reads)


def _table(format_: FileFormat, parsed) -> tuple[Table, Reads]:
    if format_ == "pdf":
        return lines_of(parsed), "text"
    if format_ == "docx":
        tables = parsed.tables
    elif format_ == "pptx":
        tables = [table for slide in parsed.slides for table in slide["tables"]]
        parsed = text_document(parsed)
    else:
        return parsed, "table"
    if tables:
        return table_of(tables[0], {}, {})[0], "table"
    return lines_of(parsed), "text"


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
