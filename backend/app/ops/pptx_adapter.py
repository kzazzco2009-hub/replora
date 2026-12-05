"""The PPTX adapter (P15.3): slides in show order, read with `zipfile` and `defusedxml`.

No `python-pptx` (formats_b_design.md, Dependencies). The show order comes from
`ppt/presentation.xml`, never from file names. Per slide: the title placeholder, the text of every
other shape (groups opened), its tables and, unless `notes` is false, its speaker notes. Slide
numbers, dates and footers are layout, not content. Pictures, charts, SmartArt and embedded
objects are counted in `PPTX_OBJECTS_IGNORED`, so nothing is skipped silently.
"""

import io
import posixpath
import zipfile
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.zip_safety import check_workbook
from app.ops.presentation import Presentation

P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
TITLES = {"title", "ctrTitle"}
LAYOUT = {"sldNum", "dt", "ftr", "hdr", "sldImg"}


def parse_pptx(
    data: bytes, source: dict[str, Any], notes: bool = True
) -> tuple[Presentation, list[Issue]]:
    try:
        if check_workbook(data):
            raise OperationError("DOCUMENT_INVALID")
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            slides, objects = [], 0
            for number, path in enumerate(_slide_paths(archive), 1):
                slide, found = _slide(archive, path, number, notes)
                slides.append(slide)
                objects += found
    except (zipfile.BadZipFile, KeyError, ParseError, DefusedXmlException) as error:
        raise OperationError("DOCUMENT_INVALID") from error
    if not any(s["title"] or s["texts"] or s["notes"] or s["tables"] for s in slides):
        raise OperationError("DOCUMENT_EMPTY")
    warnings = [Issue(code="PPTX_OBJECTS_IGNORED", path="file", params={"count": objects})]
    return Presentation(slides, source), warnings if objects else []


def _xml(archive: zipfile.ZipFile, path: str) -> Element:
    return fromstring(archive.read(path), forbid_dtd=True, forbid_entities=True,
                      forbid_external=True)  # fmt: skip


def _targets(archive: zipfile.ZipFile, part: str) -> dict[str, tuple[str, str]]:
    """A part's relationships: id → (type suffix, path in the package)."""
    folder, name = posixpath.split(part)
    rels = f"{folder}/_rels/{name}.rels"
    if rels not in archive.namelist():
        return {}
    found = [rel for rel in _xml(archive, rels) if rel.tag.rsplit("}", 1)[-1] == "Relationship"]
    return {rel.get("Id"): (rel.get("Type", "").rsplit("/", 1)[-1], _resolve(folder, rel))
            for rel in found}  # fmt: skip


def _resolve(folder: str, rel: Element) -> str:
    """A relationship target as a package path: relative to the part's folder, or absolute."""
    target = rel.get("Target", "")
    return target[1:] if target.startswith("/") else posixpath.normpath(f"{folder}/{target}")


def _slide_paths(archive: zipfile.ZipFile) -> list[str]:
    targets = _targets(archive, "ppt/presentation.xml")
    ids = _xml(archive, "ppt/presentation.xml").iter(f"{P}sldId")
    return [targets[slide.get(f"{R}id")][1] for slide in ids]


def _slide(archive: zipfile.ZipFile, path: str, number: int, notes: bool) -> tuple[dict, int]:
    title, texts, tables, objects = "", [], [], 0
    for kind, value in _shapes(_xml(archive, path).find(f"{P}cSld/{P}spTree")):
        if kind == "title":
            title = value
        elif kind == "text":
            texts.append(value)
        elif kind == "table":
            tables.append(value)
        else:
            objects += 1
    said = _notes(archive, path) if notes else ""
    slide = {"slide": number, "title": title, "texts": texts, "notes": said, "tables": tables}
    return slide, objects


def _shapes(tree: Element | None):
    """`(kind, value)` per shape: `title`, `text`, `table`, or `object` (ignored)."""
    for shape in [] if tree is None else tree:
        tag = shape.tag
        if tag == f"{P}grpSp":
            yield from _shapes(shape)
        elif tag == f"{P}sp":
            placeholder = shape.find(f"{P}nvSpPr/{P}nvPr/{P}ph")
            role = placeholder.get("type", "") if placeholder is not None else ""
            text = _text(shape)
            if role in LAYOUT or not text.strip():
                continue
            yield ("title" if role in TITLES else "text"), text
        elif tag == f"{P}graphicFrame":
            grid = shape.find(f".//{A}tbl")
            yield ("table", _table(grid)) if grid is not None else ("object", None)
        elif tag in {f"{P}pic", f"{P}contentPart"}:
            yield "object", None


def _text(element: Element) -> str:
    """Paragraphs joined by newlines; a line break inside a paragraph is a newline too."""
    paragraphs = []
    for paragraph in element.iter(f"{A}p"):
        parts = [node.text or "" if node.tag == f"{A}t" else "\n"
                 for node in paragraph.iter() if node.tag in {f"{A}t", f"{A}br"}]  # fmt: skip
        paragraphs.append("".join(parts))
    return "\n".join(paragraphs).strip()


def _table(grid: Element) -> dict[str, list]:
    rows, merged = [], []
    for r, row in enumerate(grid.findall(f"{A}tr"), 1):
        cells = []
        for c, cell in enumerate(row.findall(f"{A}tc"), 1):
            if cell.get("hMerge") == "1" or cell.get("vMerge") == "1":
                merged.append(f"R{r}C{c}")
                cells.append("")
            else:
                cells.append(_text(cell))
        rows.append(cells)
    return {"rows": rows, "merged": merged}


def _notes(archive: zipfile.ZipFile, slide: str) -> str:
    pages = [path for kind, path in _targets(archive, slide).values() if kind == "notesSlide"]
    if not pages:
        return ""
    tree = _xml(archive, pages[0]).find(f"{P}cSld/{P}spTree")
    return "\n".join(text for kind, text in _shapes(tree) if kind == "text" and text)
