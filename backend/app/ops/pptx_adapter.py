"""The PPTX adapter (P15.3): slides in show order, read with `zipfile` and `defusedxml`.

No `python-pptx` (formats_b_design.md, Dependencies). The show order comes from
`ppt/presentation.xml`, never from file names. Per slide: the title placeholder, the text of every
other shape (groups opened), its tables and, unless `notes` is false, its speaker notes. Slide
numbers, dates and footers are layout, not content. Pictures, charts, SmartArt and embedded
objects are counted in `PPTX_OBJECTS_IGNORED`, so nothing is skipped silently.

Limits (S-13): at most `MAX_SLIDES` slides, counted before any is read; each part is read once
(a slide or notes page listed twice is invalid: PowerPoint never writes one, and it would
multiply a small file) and up to `MAX_PART_BYTES`; each table is checked with `within_cap`.
"""

import io
import posixpath
import zipfile
from collections.abc import Callable
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml.ElementTree import fromstring

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.zip_safety import check_workbook
from app.ops.document import read_part
from app.ops.presentation import Presentation
from app.ops.table import within_cap

P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
TITLES = {"title", "ctrTitle"}
LAYOUT = {"sldNum", "dt", "ftr", "hdr", "sldImg"}
MAX_SLIDES = 500

Read = Callable[[str], Element]


def parse_pptx(
    data: bytes, source: dict[str, Any], notes: bool = True
) -> tuple[Presentation, list[Issue]]:
    try:
        slides, objects = _read(data, notes)
    except OperationError:
        raise
    except Exception as error:  # a damaged package: bad ZIP, unsafe XML, a missing part
        raise OperationError("DOCUMENT_INVALID") from error
    if not any(s["title"] or s["texts"] or s["notes"] or s["tables"] for s in slides):
        raise OperationError("DOCUMENT_EMPTY")
    warnings = [Issue(code="PPTX_OBJECTS_IGNORED", path="file", params={"count": objects})]
    return Presentation(slides, source), warnings if objects else []


def _read(data: bytes, notes: bool) -> tuple[list[dict], int]:
    if check_workbook(data):
        raise OperationError("DOCUMENT_INVALID")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        read, names = _reader(archive), set(archive.namelist())
        paths = _slide_paths(read, names)
        if len(paths) > MAX_SLIDES:
            raise OperationError("PPTX_TOO_MANY_SLIDES", slides=len(paths), limit=MAX_SLIDES)
        slides, objects = [], 0
        for number, path in enumerate(paths, 1):
            slide, found = _slide(read, names, path, number, notes)
            slides.append(slide)
            objects += found
    return slides, objects


def _reader(archive: zipfile.ZipFile) -> Read:
    """Parses each part at most once; a second read means the package lists a part twice."""
    seen = set()

    def read(path: str) -> Element:
        if path in seen:
            raise OperationError("DOCUMENT_INVALID")
        seen.add(path)
        return fromstring(read_part(archive, path), forbid_dtd=True, forbid_entities=True,
                          forbid_external=True)  # fmt: skip

    return read


def _targets(read: Read, names: set[str], part: str) -> dict[str, tuple[str, str]]:
    """A part's relationships: id → (type suffix, path in the package)."""
    folder, name = posixpath.split(part)
    rels = f"{folder}/_rels/{name}.rels"
    if rels not in names:
        return {}
    found = [rel for rel in read(rels) if rel.tag.rsplit("}", 1)[-1] == "Relationship"]
    return {rel.get("Id"): (rel.get("Type", "").rsplit("/", 1)[-1], _resolve(folder, rel))
            for rel in found}  # fmt: skip


def _resolve(folder: str, rel: Element) -> str:
    """A relationship target as a package path: relative to the part's folder, or absolute."""
    target = rel.get("Target", "")
    return target[1:] if target.startswith("/") else posixpath.normpath(f"{folder}/{target}")


def _slide_paths(read: Read, names: set[str]) -> list[str]:
    targets = _targets(read, names, "ppt/presentation.xml")
    ids = read("ppt/presentation.xml").iter(f"{P}sldId")
    return [targets[slide.get(f"{R}id")][1] for slide in ids]


def _slide(read: Read, names: set[str], path: str, number: int, notes: bool) -> tuple[dict, int]:
    title, texts, tables, objects = "", [], [], 0
    for kind, value in _shapes(read(path).find(f"{P}cSld/{P}spTree")):
        if kind == "title":
            title = value
        elif kind == "text":
            texts.append(value)
        elif kind == "table":
            tables.append(value)
        else:
            objects += 1
    said = _notes(read, names, path) if notes else ""
    slide = {"slide": number, "title": title, "texts": texts, "notes": said, "tables": tables}
    return slide, objects


def _shapes(tree: Element | None):
    """`(kind, value)` per shape: `title`, `text`, `table`, or `object` (ignored)."""
    for shape in _in_groups(tree):
        tag = shape.tag
        if tag == f"{P}sp":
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


def _in_groups(tree: Element | None):
    """The shapes of a tree in order, groups (`grpSp`) opened at any depth."""
    stack = [] if tree is None else [iter(tree)]
    while stack:
        for shape in stack[-1]:
            if shape.tag == f"{P}grpSp":
                stack.append(iter(shape))
                break
            yield shape
        else:
            stack.pop()


def _text(element: Element) -> str:
    """Paragraphs joined by newlines; a line break inside a paragraph is a newline too."""
    paragraphs = []
    for paragraph in element.iter(f"{A}p"):
        parts = [node.text or "" if node.tag == f"{A}t" else "\n"
                 for node in paragraph.iter() if node.tag in {f"{A}t", f"{A}br"}]  # fmt: skip
        paragraphs.append("".join(parts))
    return "\n".join(paragraphs).strip()


def _table(grid: Element) -> dict[str, list]:
    rows, merged, width = [], [], 0
    for r, row in enumerate(grid.findall(f"{A}tr"), 1):
        width = max(width, len(row.findall(f"{A}tc")))
        within_cap(r, width)
        cells = []
        for c, cell in enumerate(row.findall(f"{A}tc"), 1):
            if cell.get("hMerge") == "1" or cell.get("vMerge") == "1":
                merged.append(f"R{r}C{c}")
                cells.append("")
            else:
                cells.append(_text(cell))
        rows.append(cells)
    return {"rows": rows, "merged": merged}


def _notes(read: Read, names: set[str], slide: str) -> str:
    pages = [path for kind, path in _targets(read, names, slide).values() if kind == "notesSlide"]
    if not pages:
        return ""
    tree = read(pages[0]).find(f"{P}cSld/{P}spTree")
    return "\n".join(text for kind, text in _shapes(tree) if kind == "text" and text)
