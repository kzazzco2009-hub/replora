"""P15.1 `parse_pdf` (T15.1, S-41, formats_b_design.md decisions 3–6): one text block per page."""

import io
import itertools

import pytest
from pypdf import PageObject, PdfReader, PdfWriter

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.document import Document
from app.ops.pdf_adapter import MAX_PAGES, parse_pdf
from app.ops.registry import HANDLERS

SOURCE = {"file": "report.pdf", "file_id": "f-1"}


def text_pdf(pages: list[str], catalog_extra: str = "", encoding: str = "") -> bytes:
    """A real PDF, built by hand: one Helvetica line per page; an empty string is a blank page.

    `encoding` is the font's /Encoding, e.g. a /Differences array that maps codes to other glyphs.
    """
    count = len(pages)
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(count))
    font = 3 + 2 * count
    objects = [f"<< /Type /Catalog /Pages 2 0 R {catalog_extra}>>",
               f"<< /Type /Pages /Kids [{kids}] /Count {count} >>"]  # fmt: skip
    for i, text in enumerate(pages):
        stream = f"BT /F1 12 Tf 20 100 Td ({text}) Tj ET" if text else ""
        objects += [f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents {4 + 2 * i}"
                    f" 0 R /Resources << /Font << /F1 {font} 0 R >> >> >>",
                    f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream"]  # fmt: skip
    objects.append(f"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica {encoding}>>")
    out, offsets = bytearray(b"%PDF-1.7\n"), []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{o:010d} 00000 n \n" for o in offsets).encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    return bytes(out)


def test_each_page_is_a_block_with_its_page_number():
    document, warnings = parse_pdf(text_pdf(["Invoice 1001", "Total 250"]), SOURCE)

    assert [(b["page"], b["text"]) for b in document.blocks] == [
        (1, "Invoice 1001"), (2, "Total 250"),
    ]  # fmt: skip
    assert document.source == SOURCE
    assert warnings == []


def locked(data: bytes, password: str, owner: str = "owner secret") -> bytes:
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(data)))
    writer.encrypt(password, owner, algorithm="AES-256")
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_a_pdf_locked_only_by_an_owner_password_is_read():
    document, _ = parse_pdf(locked(text_pdf(["Statement 7"]), password=""), SOURCE)

    assert document.blocks[0]["text"] == "Statement 7"


def test_a_pdf_that_needs_a_password_to_open_is_invalid():
    with pytest.raises(OperationError) as error:
        parse_pdf(locked(text_pdf(["Statement 7"]), password="secret"), SOURCE)

    assert error.value.code == "PDF_INVALID"


def test_a_scanned_pdf_needs_ocr():
    with pytest.raises(OperationError) as error:
        parse_pdf(text_pdf(["", ""]), SOURCE)

    assert error.value.code == "PDF_NEEDS_OCR"


def test_pages_without_text_are_named_and_skipped():
    document, [warning] = parse_pdf(text_pdf(["Cover", "", "Terms", ""]), SOURCE)

    assert [b["page"] for b in document.blocks] == [1, 3]
    assert (warning.code, warning.params) == (
        "PDF_PAGES_WITHOUT_TEXT",
        {"pages": [2, 4], "count": 2},
    )


GARBLED = "/Encoding << /Differences [65 /uogonek /Zcaron /scaron /eogonek /lslash /cacute] >> "
"""An old Arabic font without a character map: its glyphs come out as Latin Extended letters."""


def test_a_page_of_garbled_glyphs_is_named_and_skipped_like_a_page_without_text():
    document, [warning] = parse_pdf(
        text_pdf(["Cover", "ABCDEF FEDCBA", "Terms"], encoding=GARBLED), SOURCE
    )

    assert [b["page"] for b in document.blocks] == [1, 3]
    assert (warning.code, warning.params) == (
        "PDF_PAGES_WITHOUT_TEXT",
        {"pages": [2], "count": 1},
    )


def test_a_pdf_of_only_garbled_glyphs_needs_ocr():
    with pytest.raises(OperationError) as error:
        parse_pdf(text_pdf(["ABCDEF", "FEDCBA ABC"], encoding=GARBLED), SOURCE)

    assert error.value.code == "PDF_NEEDS_OCR"


def test_polish_text_with_some_latin_extended_letters_is_still_read():
    polish = "/Encoding << /Differences [128 /zdotaccent /lslash] >> "
    text = "Faktura za \\201adowanie, termin p\\201atno\\200ci 14 dni"  # about 1 letter in 12

    document, warnings = parse_pdf(text_pdf([text], encoding=polish), SOURCE)

    assert document.blocks[0]["text"] == "Faktura za ładowanie, termin płatnożci 14 dni"
    assert warnings == []


def test_100_pages_are_read_and_101_fail():
    assert MAX_PAGES == 100
    document, _ = parse_pdf(text_pdf([f"p{i}" for i in range(100)]), SOURCE)
    assert len(document.blocks) == 100

    with pytest.raises(OperationError) as error:
        parse_pdf(text_pdf([f"p{i}" for i in range(101)]), SOURCE)
    assert (error.value.code, error.value.params) == (
        "PDF_TOO_MANY_PAGES",
        {"pages": 101, "limit": 100},
    )


def test_a_broken_xref_is_rebuilt():
    data = text_pdf(["Still readable"])
    broken = data[: data.rindex(b"startxref")] + b"startxref\n999999\n%%EOF\n"

    document, _ = parse_pdf(broken, SOURCE)

    assert document.blocks[0]["text"] == "Still readable"


def test_a_damaged_pdf_is_invalid():
    with pytest.raises(OperationError) as error:
        parse_pdf(b"%PDF-1.7\nnothing else", SOURCE)

    assert error.value.code == "PDF_INVALID"


def test_javascript_and_actions_are_never_run_only_text_is_read():
    action = "/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> "

    document, _ = parse_pdf(text_pdf(["Hello"], catalog_extra=action), SOURCE)

    assert [b["text"] for b in document.blocks] == ["Hello"]


def test_reading_stops_after_the_time_limit():
    ticks = itertools.count(0, 25)  # each page "takes" 25 s

    with pytest.raises(OperationError) as error:
        parse_pdf(text_pdf(["a", "b", "c", "d"]), SOURCE, clock=lambda: next(ticks))

    assert (error.value.code, error.value.params) == ("PDF_TIMEOUT", {"seconds": 60})


@pytest.mark.parametrize(("elapsed", "times_out"), [(60, False), (61, True)])
def test_the_time_limit_allows_60_seconds_and_stops_at_61(elapsed, times_out):
    ticks = iter([0, 0, elapsed])  # start, before page 1, before page 2

    if times_out:
        with pytest.raises(OperationError, match="PDF_TIMEOUT"):
            parse_pdf(text_pdf(["a", "b"]), SOURCE, clock=lambda: next(ticks))
    else:
        document, _ = parse_pdf(text_pdf(["a", "b"]), SOURCE, clock=lambda: next(ticks))
        assert len(document.blocks) == 2


@pytest.mark.parametrize("error", [ValueError, RecursionError, KeyError, TypeError])
def test_any_pypdf_failure_while_reading_is_invalid_not_a_crash(monkeypatch, error):
    """Outside `PyPdfError` the worker would retry 3 times and end with RUN_CRASHED."""

    def broken(self, **kw):
        raise error("damaged")

    monkeypatch.setattr(PageObject, "extract_text", broken)
    with pytest.raises(OperationError) as raised:
        parse_pdf(text_pdf(["a"]), SOURCE)

    assert raised.value.code == "PDF_INVALID"


def test_arabic_text_is_flagged_for_review(monkeypatch):
    monkeypatch.setattr(PageObject, "extract_text", lambda self, **kw: "فاتورة رقم 1001")

    document, [warning] = parse_pdf(text_pdf(["x"]), SOURCE)

    assert document.blocks[0]["text"] == "فاتورة رقم 1001"
    assert (warning.code, warning.params) == ("PDF_TEXT_ORDER_UNCERTAIN", {"pages": [1]})


def test_the_operation_gives_a_text_document_with_its_lineage():
    data = Data(text_pdf(["Hello"]), "pdf", {**SOURCE, "ops": ["extract_member@1"]})

    result = HANDLERS["parse_pdf", 1]({"file": data}, {})

    document = Document.from_data(result.outputs["text"])
    assert result.outputs["text"].format == "document"
    assert document.source == {**SOURCE, "ops": ["extract_member@1", "parse_pdf@1"]}
    assert document.blocks == [{"page": 1, "text": "Hello"}]
