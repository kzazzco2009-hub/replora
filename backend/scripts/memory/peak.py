"""S-13 memory guard evidence: peak memory of one parse of a worst-case input.

Usage: `uv run python scripts/memory/peak.py <format> <MiB>` (one case per process). Prints the
input size, the parsed cell count and the peak resident memory (RSS) above the process's
starting point. Inputs are many tiny cells, the most memory per input byte.
"""

import io
import sys
import time
import zipfile

import psutil

from app.core.engine.executor import OperationError
from app.ops.csv_adapter import parse_csv
from app.ops.docx_adapter import parse_docx
from app.ops.json_adapter import parse_json
from app.ops.txt_adapter import parse_txt
from app.ops.xls_adapter import parse_xls
from app.ops.xlsx_adapter import parse_xlsx
from app.ops.xml_adapter import parse_xml

COLUMNS = 10
SOURCE = {"file_id": "00000000-0000-0000-0000-000000000000", "name": "big"}


def rows(count: int):
    return ([f"{r % 10}" for _ in range(COLUMNS)] for r in range(count))


def csv_bytes(size: int) -> bytes:
    line = ",".join("1" * COLUMNS) + "\n"
    header = ",".join(f"c{i}" for i in range(COLUMNS)) + "\n"
    return (header + line * (size // len(line))).encode()


def txt_bytes(size: int) -> bytes:
    return ("1\n" * (size // 2)).encode()


def json_bytes(size: int) -> bytes:
    record = "{" + ",".join(f'"c{i}":1' for i in range(COLUMNS)) + "}"
    return ("[" + ",".join([record] * (size // (len(record) + 1))) + "]").encode()


def xml_bytes(size: int) -> bytes:
    record = "<r>" + "".join(f"<c{i}>1</c{i}>" for i in range(COLUMNS)) + "</r>"
    return ("<rows>" + record * (size // len(record)) + "</rows>").encode()


def xlsx_bytes(size: int) -> bytes:
    """A sample sets the compressed bytes per row; the real workbook is scaled from it."""
    sample = _workbook(10_000)
    return _workbook(int(10_000 * size / len(sample)))


def _workbook(count: int) -> bytes:
    from openpyxl import Workbook

    book = Workbook(write_only=True)
    sheet = book.create_sheet("data")
    sheet.append([f"c{i}" for i in range(COLUMNS)])
    for row in rows(count):
        sheet.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def xls_bytes(size: int) -> bytes:
    import xlwt

    book = xlwt.Workbook()
    sheet = book.add_sheet("data")
    count = min(65_535, size // (COLUMNS * 10))
    for c in range(COLUMNS):
        sheet.write(0, c, f"c{c}")
    for r in range(1, count + 1):
        for c in range(COLUMNS):
            sheet.write(r, c, "1")
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def docx_bytes(size: int, paragraph: str = "<w:p><w:r><w:t>1</w:t></w:r></w:p>") -> bytes:
    """Stored, not deflated: repeated XML deflates past the ZIP ratio limit and is refused."""
    head = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    body = paragraph * (size // len(paragraph))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("word/document.xml", f"{head}<w:body>{body}</w:body></w:document>")
    return out.getvalue()


def docx_empty_bytes(size: int) -> bytes:
    """Empty paragraphs: one element per `<`, the most tree per byte."""
    return docx_bytes(size, "<w:p/>")


CASES = {
    "csv": (csv_bytes, parse_csv),
    "txt": (txt_bytes, parse_txt),
    "json": (json_bytes, parse_json),
    "xml": (xml_bytes, parse_xml),
    "xlsx": (xlsx_bytes, parse_xlsx),
    "xls": (xls_bytes, parse_xls),
    "docx": (docx_bytes, parse_docx),
    "docx-empty": (docx_empty_bytes, parse_docx),
}


def main(kind: str, mib: float) -> None:
    build, parse = CASES[kind]
    data = build(int(mib * 1024 * 1024))
    process = psutil.Process()
    before = process.memory_info().rss
    started = time.monotonic()
    try:
        parsed, _ = parse(data, SOURCE)
        result = (f"cells={sum(len(row) for row in parsed.rows):,}" if hasattr(parsed, "rows")
                  else f"blocks={len(parsed.blocks):,}")  # fmt: skip
    except OperationError as error:  # the cap: what matters is the memory spent before it
        result = f"refused={error.code}"
    info = process.memory_info()
    high = max(info.rss, getattr(info, "peak_wset", 0))  # Windows: includes building the input
    seconds = time.monotonic() - started
    print(f"{kind} input={len(data) / 2**20:.1f} MiB {result} "
          f"peak_over_start={(high - before) / 2**20:.0f} MiB seconds={seconds:.1f}")  # fmt: skip


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]))
