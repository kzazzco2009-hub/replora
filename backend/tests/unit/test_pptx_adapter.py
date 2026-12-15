"""P15.3 `parse_pptx`, `presentation_text`, `presentation_table` (T15.3; formats_b_design 3–5)."""

import io
import zipfile

import pytest
from test_detect_formats import zipped

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.document import Document
from app.ops.pptx_adapter import parse_pptx
from app.ops.presentation import Presentation
from app.ops.registry import HANDLERS
from app.ops.table import Table

SOURCE = {"file": "deck.pptx", "file_id": "f-3"}
NS = ('xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')  # fmt: skip
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
UNSAFE = b"<!DOCTYPE x [<!ENTITY e 'x'>]><x>&e;</x>"


def shape(*paragraphs: str, placeholder: str = "") -> str:
    ph = (
        f'<p:nvSpPr><p:nvPr><p:ph type="{placeholder}"/></p:nvPr></p:nvSpPr>' if placeholder else ""
    )
    body = "".join(f"<a:p><a:r><a:t>{text}</a:t></a:r></a:p>" for text in paragraphs)
    return f"<p:sp>{ph}<p:txBody>{body}</p:txBody></p:sp>"


def table(*rows: list[str], merged: str = "") -> str:
    cells = "".join("<a:tr>" + "".join(
        f"<a:tc{merged if (r, c) == (0, 1) else ''}><a:txBody><a:p><a:r><a:t>{cell}</a:t></a:r>"
        f"</a:p></a:txBody></a:tc>" for c, cell in enumerate(row)) + "</a:tr>"
        for r, row in enumerate(rows))  # fmt: skip
    return f"<p:graphicFrame><a:graphic><a:graphicData><a:tbl>{cells}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>"  # noqa: E501


def pptx(
    *slides: str, notes: dict[int, str] | None = None, order: list[int] | None = None
) -> bytes:
    """Slides as shape XML. `order` lists slide files in show order (default 1..n)."""
    order = order or list(range(1, len(slides) + 1))
    ids = "".join(f'<p:sldId id="{255 + n}" r:id="rId{n}"/>' for n in order)
    rels = "".join(f'<Relationship Id="rId{n}" Type="{REL}/slide" Target="slides/slide{n}.xml"/>'
                   for n in range(1, len(slides) + 1))  # fmt: skip
    parts = {
        "[Content_Types].xml": b"<Types/>",
        "ppt/presentation.xml": (
            f"<p:presentation {NS}><p:sldIdLst>{ids}</p:sldIdLst></p:presentation>".encode()
        ),
        "ppt/_rels/presentation.xml.rels": f"<Relationships>{rels}</Relationships>".encode(),
    }  # fmt: skip
    for n, content in enumerate(slides, 1):
        parts[f"ppt/slides/slide{n}.xml"] = (
            f"<p:sld {NS}><p:cSld><p:spTree>{content}</p:spTree></p:cSld></p:sld>".encode()
        )
        if n in (notes or {}):
            parts[f"ppt/slides/_rels/slide{n}.xml.rels"] = (
                f'<Relationships><Relationship Id="rId9" Type="{REL}/notesSlide" '
                f'Target="../notesSlides/notesSlide{n}.xml"/></Relationships>'.encode()
            )
            parts[f"ppt/notesSlides/notesSlide{n}.xml"] = (
                f"<p:notes {NS}><p:cSld><p:spTree>{shape(notes[n], placeholder='body')}"
                f"{shape('7', placeholder='sldNum')}</p:spTree></p:cSld></p:notes>".encode()
            )
    return zipped(**parts)


def test_slides_come_in_show_order_with_title_texts_notes_and_tables():
    deck = pptx(shape("Q1 results", placeholder="title") + shape("Sales up", "Costs down"),
                shape("Appendix", placeholder="title") + table(["id", "amount"], ["A-1", "5"]),
                notes={1: "Say thanks"}, order=[2, 1])  # fmt: skip

    presentation, warnings = parse_pptx(deck, SOURCE)

    assert presentation.slides == [
        {"slide": 1, "title": "Appendix", "texts": [], "notes": "",
         "tables": [{"rows": [["id", "amount"], ["A-1", "5"]], "merged": []}]},
        {"slide": 2, "title": "Q1 results", "texts": ["Sales up\nCosts down"],
         "notes": "Say thanks", "tables": []},
    ]  # fmt: skip
    assert presentation.source == SOURCE
    assert warnings == []


def test_notes_can_be_left_out():
    presentation, _ = parse_pptx(pptx(shape("Hi"), notes={1: "secret"}), SOURCE, notes=False)

    assert presentation.slides[0]["notes"] == ""


def test_arabic_text_and_grouped_shapes_are_read():
    group = f"<p:grpSp>{shape('مرحبا بالعالم')}</p:grpSp>"

    presentation, _ = parse_pptx(pptx(group), SOURCE)

    assert presentation.slides[0]["texts"] == ["مرحبا بالعالم"]


def test_pictures_charts_and_objects_are_a_warning():
    chart = "<p:graphicFrame><a:graphic><a:graphicData><c:chart xmlns:c='urn:c'/></a:graphicData></a:graphic></p:graphicFrame>"  # noqa: E501

    _, [warning] = parse_pptx(pptx(shape("Text") + "<p:pic/>" + chart), SOURCE)

    assert (warning.code, warning.params) == ("PPTX_OBJECTS_IGNORED", {"count": 2})


def test_merged_table_cells_are_named():
    presentation, _ = parse_pptx(pptx(table(["a", "b"], ["1", "2"], merged=' hMerge="1"')), SOURCE)

    assert presentation.slides[0]["tables"] == [
        {"rows": [["a", ""], ["1", "2"]], "merged": ["R1C2"]}
    ]


@pytest.mark.parametrize(("data", "code"), [
    (pptx(shape("")), "DOCUMENT_EMPTY"),
    (zipped(**{"ppt/presentation.xml": UNSAFE}), "DOCUMENT_INVALID"),
    (zipped(**{"other.xml": b"<x/>"}), "DOCUMENT_INVALID"),
])  # fmt: skip
def test_empty_unsafe_or_damaged_decks_fail(data, code):
    with pytest.raises(OperationError) as error:
        parse_pptx(data, SOURCE)

    assert error.value.code == code


def presentation_data(*slides: dict) -> Data:
    return Presentation(list(slides), {**SOURCE, "ops": ["parse_pptx@1"]}).to_data()


def slide(n: int, title: str = "", texts=(), notes: str = "", tables=()) -> dict:
    return {
        "slide": n,
        "title": title,
        "texts": list(texts),
        "notes": notes,
        "tables": list(tables),
    }


def test_presentation_text_is_one_block_per_slide_with_text():
    data = presentation_data(slide(1, "Title", ["Body"], "Notes"), slide(2), slide(3, texts=["x"]))

    result = HANDLERS["presentation_text", 1]({"slides": data}, {})

    document = Document.from_data(result.outputs["text"])
    assert document.blocks == [
        {"slide": 1, "text": "Title\nBody\nNotes"},
        {"slide": 3, "text": "x"},
    ]
    assert document.source == {**SOURCE, "ops": ["parse_pptx@1", "presentation_text@1"]}


def test_presentation_table_takes_the_first_slide_with_a_table_and_names_the_slide():
    first = {"rows": [["id", "amount"], ["A-1", "5"]], "merged": []}
    data = presentation_data(slide(1, "Intro"), slide(2, tables=[first]),
                             slide(3, tables=[{"rows": [["x"]], "merged": []}]))  # fmt: skip

    result = HANDLERS["presentation_table", 1]({"slides": data}, {})

    table = Table.from_data(result.outputs["table"])
    assert (table.columns, table.rows) == (["id", "amount"], [["A-1", "5"]])
    assert table.lineage[0] == {**SOURCE, "slide": 2, "table": 1, "row": 2,
                                "ops": ["parse_pptx@1", "presentation_table@1"]}  # fmt: skip
    assert [(w.code, w.params) for w in result.warnings] == [("TABLES_IGNORED", {"count": 1})]


def test_a_named_slide_and_table_are_read_or_not_found():
    data = presentation_data(slide(1, tables=[{"rows": [["a"], ["1"]], "merged": []}]))

    assert HANDLERS["presentation_table", 1]({"slides": data}, {"slide": 1, "table": 1}).outputs
    with pytest.raises(OperationError) as error:
        HANDLERS["presentation_table", 1]({"slides": data}, {"slide": 1, "table": 2})
    assert (error.value.code, error.value.params) == (
        "TABLE_NOT_FOUND", {"slide": 1, "table": 2, "tables": 1},
    )  # fmt: skip
    with pytest.raises(OperationError) as error:
        HANDLERS["presentation_table", 1]({"slides": presentation_data(slide(1))}, {})
    assert error.value.code == "TABLE_NOT_FOUND"


def test_parse_pptx_is_an_operation():
    result = HANDLERS["parse_pptx", 1]({"file": Data(pptx(shape("Hi")), "pptx", SOURCE)}, {})

    presentation = Presentation.from_data(result.outputs["slides"])
    assert result.outputs["slides"].format == "presentation"
    assert presentation.source == {**SOURCE, "ops": ["parse_pptx@1"]}


def repacked(data: bytes, method: int = zipfile.ZIP_DEFLATED, **changes: str) -> bytes:
    """The deck with some parts replaced; stored when deflating would pass the ZIP ratio."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as source, zipfile.ZipFile(out, "w", method) as target:
        for name in source.namelist():
            target.writestr(name, changes.get(name, source.read(name)))
    return out.getvalue()


def test_a_slide_listed_twice_is_invalid_not_read_again():
    """`presentation.xml` may list one slide millions of times: a small file, a huge output."""
    with pytest.raises(OperationError, match="DOCUMENT_INVALID"):
        parse_pptx(pptx(shape("a"), order=[1, 1]), SOURCE)


def test_slides_sharing_one_notes_page_are_invalid():
    deck = pptx(shape("a"), shape("b"), notes={1: "x", 2: "y"})
    shared = (f'<Relationships><Relationship Id="rId9" Type="{REL}/notesSlide" '
              'Target="../notesSlides/notesSlide1.xml"/></Relationships>')  # fmt: skip

    with pytest.raises(OperationError, match="DOCUMENT_INVALID"):
        parse_pptx(repacked(deck, **{"ppt/slides/_rels/slide2.xml.rels": shared}), SOURCE)


def test_a_deck_over_the_slide_cap_fails_before_any_slide_is_read(monkeypatch):
    monkeypatch.setattr("app.ops.pptx_adapter.MAX_SLIDES", 2)

    parse_pptx(pptx(shape("a"), shape("b")), SOURCE)
    with pytest.raises(OperationError) as error:
        parse_pptx(pptx(shape("a"), shape("b"), "<broken"), SOURCE)

    assert (error.value.code, error.value.params) == ("PPTX_TOO_MANY_SLIDES",
                                                      {"slides": 3, "limit": 2})  # fmt: skip


def test_a_part_over_the_size_cap_is_too_large(monkeypatch):
    monkeypatch.setattr("app.ops.document.MAX_PART_BYTES", 1000)

    with pytest.raises(OperationError, match="DOCUMENT_TOO_LARGE"):
        parse_pptx(pptx(shape("x" * 2000)), SOURCE)


def test_a_table_over_the_cell_cap_is_too_large(monkeypatch):
    monkeypatch.setattr("app.ops.table.MAX_CELLS", 4)

    parse_pptx(pptx(table(["a", "b"], ["c", "d"])), SOURCE)
    with pytest.raises(OperationError, match="TABLE_TOO_LARGE"):
        parse_pptx(pptx(table(["a", "b"], ["c", "d"], ["e", "f"])), SOURCE)


def test_deeply_nested_groups_are_read_without_recursion():
    depth = 5000
    deck = pptx(shape("top"))
    slide = (f"<p:sld {NS}><p:cSld><p:spTree>" + "<p:grpSp>" * depth + shape("deep")
             + "</p:grpSp>" * depth + "</p:spTree></p:cSld></p:sld>")  # fmt: skip

    presentation, _ = parse_pptx(
        repacked(deck, zipfile.ZIP_STORED, **{"ppt/slides/slide1.xml": slide}), SOURCE
    )

    assert presentation.slides[0]["texts"] == ["deep"]
