"""P15.2 `parse_docx` and `document_table` (T15.2, S-38, S-42; formats_b_design.md 3–5)."""

import io
import zipfile

import pytest
from test_detect_formats import zipped

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.document import Document
from app.ops.docx_adapter import parse_docx
from app.ops.registry import HANDLERS
from app.ops.table import Table

SOURCE = {"file": "letter.docx", "file_id": "f-2"}
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def p(text: str, style: str = "", numbered: bool = False) -> str:
    props = (f'<w:pStyle w:val="{style}"/>' if style else "") + ("<w:numPr/>" if numbered else "")
    runs = "".join(f"<w:r><w:t xml:space='preserve'>{part}</w:t></w:r>" for part in text.split("|"))
    return f"<w:p><w:pPr>{props}</w:pPr>{runs}</w:p>"


def tc(text: str, props: str = "") -> str:
    return f"<w:tc><w:tcPr>{props}</w:tcPr>{p(text)}</w:tc>"


def tbl(*rows: list[str]) -> str:
    return "<w:tbl>" + "".join("<w:tr>" + "".join(tc(c) for c in row) + "</w:tr>"
                               for row in rows) + "</w:tbl>"  # fmt: skip


def docx(body: str, **parts: str) -> bytes:
    document = f"<w:document {W}><w:body>{body}</w:body></w:document>"
    extra = {name: f"<w:x {W}>{xml}</w:x>".encode() for name, xml in parts.items()}
    return zipped(
        **{"[Content_Types].xml": b"<Types/>", "word/document.xml": document.encode(), **extra}
    )


def test_paragraphs_are_blocks_in_body_order_with_their_style():
    body = (
        p("Quarterly report", "Heading1")
        + p("")
        + p("Sales grew.")
        + p("First point", numbered=True)
    )

    document, warnings = parse_docx(docx(body), SOURCE)

    assert document.blocks == [
        {"paragraph": 1, "text": "Quarterly report", "style": "heading"},
        {"paragraph": 3, "text": "Sales grew."},
        {"paragraph": 4, "text": "First point", "style": "list"},
    ]
    assert warnings == []


def test_arabic_runs_keep_their_reading_order():
    document, _ = parse_docx(docx(p("مرحبا |بالعالم|، 2026")), SOURCE)

    assert document.blocks[0]["text"] == "مرحبا بالعالم، 2026"


def test_tabs_breaks_and_text_boxes_are_read_but_deleted_text_is_not():
    body = ("<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r>"
            "<w:del><w:r><w:delText>gone</w:delText></w:r></w:del>"
            "<w:r><w:drawing><w:txbxContent><w:p><w:r><w:t> boxed</w:t></w:r></w:p>"
            "</w:txbxContent></w:drawing></w:r></w:p>")  # fmt: skip

    document, warnings = parse_docx(docx(body), SOURCE)

    assert document.blocks[0]["text"] == "a\tb\nc boxed"
    assert warnings == []


def test_tables_are_kept_with_their_merged_cells():
    merged = "<w:tbl><w:tr>" + tc("Region", '<w:gridSpan w:val="2"/>') + "</w:tr><w:tr>" \
             + tc("East") + tc("10") + "</w:tr></w:tbl>"  # fmt: skip

    document, _ = parse_docx(
        docx(p("Intro") + tbl(["id", "amount"], ["A-1", "5"]) + merged), SOURCE
    )

    assert document.tables == [
        {"rows": [["id", "amount"], ["A-1", "5"]], "merged": []},
        {"rows": [["Region", ""], ["East", "10"]], "merged": ["R1C2"]},
    ]
    assert [b["text"] for b in document.blocks] == ["Intro"]


def test_embedded_objects_and_ignored_parts_are_warnings():
    body = p("Text") + "<w:p><w:r><w:object/></w:r><w:r><w:drawing/></w:r></w:p>"
    data = docx(body, **{"word/header1.xml": p("Confidential"), "word/footnotes.xml": p("Note"),
                         "word/footer1.xml": p("")})  # fmt: skip

    _, warnings = parse_docx(data, SOURCE)

    assert [(w.code, w.params) for w in warnings] == [
        ("DOCX_OBJECTS_IGNORED", {"count": 2}),
        ("DOCX_PARTS_IGNORED", {"parts": ["footnotes", "header"]}),
    ]


@pytest.mark.parametrize("data", [
    docx(p("")),
    docx(p("   ")),
])  # fmt: skip
def test_a_document_without_text_is_empty(data):
    with pytest.raises(OperationError) as error:
        parse_docx(data, SOURCE)

    assert error.value.code == "DOCUMENT_EMPTY"


@pytest.mark.parametrize("data", [
    zipped(**{"word/document.xml": b'<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>'}),
    zipped(**{"word/document.xml": b"<w:document><w:body>"}),
    zipped(**{"other.xml": b"<x/>"}),
    b"not a zip",
])  # fmt: skip
def test_unsafe_or_damaged_documents_are_invalid(data):
    with pytest.raises(OperationError) as error:
        parse_docx(data, SOURCE)

    assert error.value.code == "DOCUMENT_INVALID"


def document_data(*tables: dict) -> Data:
    source = {**SOURCE, "ops": ["parse_docx@1"]}
    return Document([{"paragraph": 1, "text": "x"}], list(tables), source).to_data()


def test_a_table_becomes_rows_under_its_header_with_lineage():
    data = document_data({"rows": [["id", "amount"], ["A-1", "5"], ["A-2"]], "merged": []})

    result = HANDLERS["document_table", 1]({"text": data}, {})

    table = Table.from_data(result.outputs["table"])
    assert (table.columns, table.rows) == (["id", "amount"], [["A-1", "5"], ["A-2", ""]])
    assert table.lineage[0] == {**SOURCE, "table": 1, "row": 2,
                                "ops": ["parse_docx@1", "document_table@1"]}  # fmt: skip
    assert result.warnings == []


def test_other_tables_and_merged_cells_are_warnings():
    first = {"rows": [["a", "b"], ["1", "2"]], "merged": ["R2C2"]}
    data = document_data(first, {"rows": [["x"]], "merged": []}, {"rows": [["y"]], "merged": []})

    result = HANDLERS["document_table", 1]({"text": data}, {})

    assert [(w.code, w.params) for w in result.warnings] == [
        ("TABLES_IGNORED", {"count": 2}),
        ("TABLE_MERGED_CELLS", {"cells": ["R2C2"]}),
    ]


@pytest.mark.parametrize(("tables", "params", "code", "details"), [
    ([], {}, "TABLE_NOT_FOUND", {"table": 1, "tables": 0}),
    ([{"rows": [["a"]], "merged": []}], {"table": 2}, "TABLE_NOT_FOUND", {"table": 2, "tables": 1}),
    ([{"rows": [["a", "a "]], "merged": []}], {}, "TABLE_DUPLICATE_HEADER", {"columns": ["a"]}),
])  # fmt: skip
def test_a_missing_table_or_a_duplicate_header_fails(tables, params, code, details):
    with pytest.raises(OperationError) as error:
        HANDLERS["document_table", 1]({"text": document_data(*tables)}, params)

    assert (error.value.code, error.value.params) == (code, details)


def test_parse_docx_is_an_operation():
    data = Data(docx(p("Hello")), "docx", SOURCE)

    result = HANDLERS["parse_docx", 1]({"file": data}, {})

    document = Document.from_data(result.outputs["text"])
    assert document.blocks == [{"paragraph": 1, "text": "Hello"}]
    assert document.source == {**SOURCE, "ops": ["parse_docx@1"]}


MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'


def test_a_text_box_stored_twice_by_word_is_read_once():
    """Word writes a text box as `mc:AlternateContent`: a Choice and a Fallback, same text."""
    box = "<w:txbxContent><w:p><w:r><w:t> boxed</w:t></w:r></w:p></w:txbxContent>"
    body = (f"<w:p {MC}><w:r><w:t>a</w:t></w:r><w:r><mc:AlternateContent>"
            f"<mc:Choice><w:drawing>{box}</w:drawing></mc:Choice>"
            f"<mc:Fallback><w:pict>{box}</w:pict></mc:Fallback>"
            "</mc:AlternateContent></w:r></w:p>")  # fmt: skip

    document, warnings = parse_docx(docx(body), SOURCE)

    assert document.blocks[0]["text"] == "a boxed"
    assert warnings == []


def test_a_huge_grid_span_in_a_tiny_file_is_too_large_before_any_cell_is_made():
    span = "<w:tbl><w:tr>" + tc("x", '<w:gridSpan w:val="2000000000"/>') + "</w:tr></w:tbl>"

    with pytest.raises(OperationError) as error:
        parse_docx(docx(p("Intro") + span), SOURCE)

    assert (error.value.code, error.value.params) == ("TABLE_TOO_LARGE", {"limit": 1_000_000})


def test_a_grid_span_that_is_not_a_number_is_invalid():
    span = "<w:tbl><w:tr>" + tc("x", '<w:gridSpan w:val="x"/>') + "</w:tr></w:tbl>"

    with pytest.raises(OperationError, match="DOCUMENT_INVALID"):
        parse_docx(docx(p("Intro") + span), SOURCE)


def test_a_table_over_the_cell_cap_is_too_large(monkeypatch):
    monkeypatch.setattr("app.ops.table.MAX_CELLS", 100)  # spans: many cells from a few tags
    row = "<w:tr>" + tc("x", '<w:gridSpan w:val="50"/>') + "</w:tr>"

    parse_docx(docx(p("Intro") + f"<w:tbl>{row * 2}</w:tbl>"), SOURCE)  # 2 x 50 cells
    with pytest.raises(OperationError, match="TABLE_TOO_LARGE"):
        parse_docx(docx(p("Intro") + f"<w:tbl>{row * 3}</w:tbl>"), SOURCE)


@pytest.mark.parametrize("part", ["word/document.xml", "word/header1.xml"])
@pytest.mark.parametrize("filler", [b"<w:p>" * 400, b"1" * 2000])  # many tags, or one long text
def test_a_part_over_the_size_cap_is_refused_before_its_tree_is_built(monkeypatch, part, filler):
    """S-13: the ZIP limits allow 200 MiB of XML; 195 MiB of text in one paragraph took 2.8 GiB."""
    monkeypatch.setattr("app.ops.document.MAX_PART_BYTES", 1000)
    unclosed = f"<w:document {W}><w:body>".encode() + filler  # never parsed
    parts = {"word/document.xml": f"<w:document {W}><w:body>{p('Intro')}</w:body></w:document>",
             "word/header1.xml": f"<w:hdr {W}>{p('h')}</w:hdr>"}  # fmt: skip
    parts = {name: xml.encode() for name, xml in parts.items()} | {part: unclosed}
    data = zipped(**{"[Content_Types].xml": b"<Types/>"}, **parts)

    with pytest.raises(OperationError, match="DOCUMENT_TOO_LARGE"):
        parse_docx(data, SOURCE)


def test_deeply_nested_content_controls_are_read_without_recursion():
    depth = 5000
    body = "<w:sdt><w:sdtContent>" * depth + p("deep") + "</w:sdtContent></w:sdt>" * depth

    document = f"<w:document {W}><w:body>{body}</w:body></w:document>".encode()
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as archive:  # deflated is over the ratio
        archive.writestr("word/document.xml", document)

    parsed, _ = parse_docx(out.getvalue(), SOURCE)

    assert parsed.blocks == [{"paragraph": 1, "text": "deep"}]
