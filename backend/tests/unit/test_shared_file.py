"""P12.2 and S-72: what a file may tell the AI planner, with and without consent to samples."""

import io
import json

import pytest
import xlwt
from openpyxl import Workbook
from test_docx_adapter import docx, p, tbl
from test_pdf_adapter import text_pdf
from test_pptx_adapter import pptx, shape

from app.ops.shared import HeaderLooksLikeData, shared_file

ROWS = 8
CSV = b"order_id,amount\n" + b"".join(b"SECRET-%d,9%d.5\n" % (n, n) for n in range(ROWS))


def test_by_default_it_holds_metadata_and_no_cell_values():
    shared = shared_file("orders.csv", "csv", CSV, share_samples=False)

    assert shared.model_dump() == {
        "label": "orders.csv", "format": "csv", "reads": "table", "row_count": ROWS,
        "sample_rows": [],
        "columns": [{"name": "order_id", "kind": "text"}, {"name": "amount", "kind": "number"}],
    }  # fmt: skip


def test_with_consent_it_adds_the_first_five_rows_only():
    shared = shared_file("orders.csv", "csv", CSV, share_samples=True)

    assert shared.sample_rows == [[f"SECRET-{n}", f"9{n}.5"] for n in range(5)]


def test_json_values_stay_out_too():
    content = json.dumps([{"name": "سارة", "total": 5}]).encode()

    assert "سارة" not in shared_file("a.json", "json", content, False).model_dump_json()


def test_a_long_sample_cell_is_cut():
    content = b"note\n" + b"x" * 500 + b"\n"

    assert shared_file("a.csv", "csv", content, True).sample_rows == [["x" * 200]]


@pytest.mark.parametrize("first", ["O-1,100", "O-1,2026-01-31", "sara@example.com,Cairo"])
@pytest.mark.parametrize("consent", [False, True])
def test_a_file_with_no_header_row_is_refused(first, consent):
    with pytest.raises(HeaderLooksLikeData):
        shared_file("a.csv", "csv", f"{first}\nO-2,200\n".encode(), consent)


@pytest.mark.parametrize("header", ["رقم الطلب,المبلغ", "id,total 2026", "Name,E-mail"])
def test_an_ordinary_header_is_accepted(header):
    assert shared_file("a.csv", "csv", f"{header}\na,b\n".encode(), False).row_count == 1


def xlsx() -> bytes:
    book = Workbook()
    for row in (["id", "amount"], ["A", 1], ["B", 2]):
        book.active.append(row)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def xls() -> bytes:
    book = xlwt.Workbook()
    sheet = book.add_sheet("Orders")
    for r, row in enumerate((["id", "amount"], ["A", 1], ["B", 2])):
        for c, value in enumerate(row):
            sheet.write(r, c, value)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


XML = (
    b"<orders><order><id>A</id><amount>1</amount></order>"
    b"<order><id>B</id><amount>2</amount></order></orders>"
)
FORMATS = [
    ("txt", b"first line\nsecond line\n", "table", ["line"]),
    ("xlsx", xlsx(), "table", ["id", "amount"]),
    ("xls", xls(), "table", ["id", "amount"]),
    ("xml", XML, "table", ["id", "amount"]),
    ("docx", docx(tbl(["id", "amount"], ["A", "1"], ["B", "2"])), "table", ["id", "amount"]),
    ("docx", docx(p("Dear Sara") + p("Thanks")), "text", ["paragraph", "text"]),
    ("pptx", pptx(shape("Q1"), shape("Q2")), "text", ["slide", "text"]),
    ("pdf", text_pdf(["Invoice 1", "Total 2"]), "text", ["page", "text"]),
]  # fmt: skip


@pytest.mark.parametrize(("format_", "content", "reads", "columns"), FORMATS)
def test_every_draft_format_is_shared_as_it_will_be_read(format_, content, reads, columns):
    shared = shared_file(f"a.{format_}", format_, content, share_samples=False)

    assert (shared.format, shared.reads) == (format_, reads)
    assert [c.name for c in shared.columns] == columns
    assert (shared.row_count, shared.sample_rows) == (2, [])


def test_a_document_sample_is_its_text_lines_with_consent():
    shared = shared_file("a.pdf", "pdf", text_pdf(["Invoice 1", "Total 2"]), share_samples=True)

    assert shared.sample_rows == [["1", "Invoice 1"], ["2", "Total 2"]]
