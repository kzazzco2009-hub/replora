"""The DOCX adapter (P15.2): paragraphs and tables from `word/document.xml`, read with `defusedxml`.

No `python-docx` (formats_b_design.md, Dependencies): a DOCX is a ZIP of XML, and only the body
is needed. Paragraphs come in body order with their number among the body's paragraphs; text
boxes are read into their paragraph, deleted (tracked) text is not. Tables keep their cells,
merged cells padded with `""`. Nothing is lost silently: embedded objects and the parts not read
(headers, footers, notes, comments) are warnings (S-42).

S-13: each part is read up to `MAX_PART_BYTES`, and a table's size is checked before its cells
are made (`within_cap`). Word stores a text box twice (`mc:Choice` and `mc:Fallback`);
only the Choice is read.
"""

import io
import re
import zipfile
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml.ElementTree import fromstring

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.zip_safety import check_workbook
from app.ops.document import Document, read_part
from app.ops.table import within_cap

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
IGNORED_PARTS = re.compile(r"^word/(header|footer|footnotes|endnotes|comments)\d*\.xml$")
OBJECTS = {f"{W}object", f"{W}pict", f"{W}drawing"}
FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
BLOCKS = {f"{W}p", f"{W}tbl"}
CONTROLS = {f"{W}sdt", f"{W}sdtContent"}


def parse_docx(data: bytes, source: dict[str, Any]) -> tuple[Document, list[Issue]]:
    try:
        body, parts = _read(data)
        blocks, tables = _body(body)
    except OperationError:
        raise
    except Exception as error:  # a damaged part: bad ZIP, unsafe XML, a span that is not a number
        raise OperationError("DOCUMENT_INVALID") from error
    if not blocks and not any(cell for t in tables for row in t["rows"] for cell in row):
        raise OperationError("DOCUMENT_EMPTY")
    return Document(blocks, tables, source), _warnings(body, parts)


def _read(data: bytes) -> tuple[Element, list[str]]:
    if check_workbook(data):
        raise OperationError("DOCUMENT_INVALID")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        body = _xml(read_part(archive, "word/document.xml")).find(f"{W}body")
        parts = sorted({match[1] for name in archive.namelist()
                        if (match := IGNORED_PARTS.match(name))
                        and _text(_xml(read_part(archive, name))).strip()})  # fmt: skip
    if body is None:
        raise OperationError("DOCUMENT_INVALID")
    return body, parts


def _xml(content: bytes) -> Element:
    return fromstring(content, forbid_dtd=True, forbid_entities=True, forbid_external=True)


def _body(body: Element) -> tuple[list[dict], list[dict]]:
    blocks, tables, number = [], [], 0
    for element in _children(body):
        if element.tag == f"{W}tbl":
            tables.append(_table(element))
            continue
        number += 1
        text = _text(element)
        if text.strip():
            blocks.append({"paragraph": number, "text": text, **_style(element)})
    return blocks, tables


def _children(element: Element):
    """Body paragraphs and tables in order; content controls (`sdt`) are opened, at any depth."""
    stack = [iter(element)]
    while stack:
        for child in stack[-1]:
            if child.tag in BLOCKS:
                yield child
            elif child.tag in CONTROLS:
                stack.append(iter(child))
                break
        else:
            stack.pop()


def _nodes(element: Element):
    """Every node under `element` except the `mc:Fallback` copies."""
    stack = [element]
    while stack:
        node = stack.pop()
        yield node
        stack.extend(reversed([child for child in node if child.tag != FALLBACK]))


def _text(element: Element) -> str:
    parts = []
    for node in _nodes(element):
        if node.tag == f"{W}t":
            parts.append(node.text or "")
        elif node.tag == f"{W}tab":
            parts.append("\t")
        elif node.tag in {f"{W}br", f"{W}cr"}:
            parts.append("\n")
    return "".join(parts)


def _style(paragraph: Element) -> dict[str, str]:
    style = paragraph.find(f"{W}pPr/{W}pStyle")
    if style is not None and style.get(f"{W}val", "").lower().startswith(("heading", "title")):
        return {"style": "heading"}
    return {"style": "list"} if paragraph.find(f"{W}pPr/{W}numPr") is not None else {}


def _table(table: Element) -> dict[str, list]:
    rows, merged, width = [], [], 0
    for r, row in enumerate(table.findall(f"{W}tr"), 1):
        width = max(width, sum(_span(cell) for cell in row.findall(f"{W}tc")))
        within_cap(r, width)
        cells = []
        for cell in row.findall(f"{W}tc"):
            continued = cell.find(f"{W}tcPr/{W}vMerge")
            if continued is not None and continued.get(f"{W}val") != "restart":
                merged.append(f"R{r}C{len(cells) + 1}")
                cells.append("")
            else:
                cells.append("\n".join(_text(p) for p in cell.findall(f"{W}p")))
            for _ in range(_span(cell) - 1):
                merged.append(f"R{r}C{len(cells) + 1}")
                cells.append("")
        rows.append(cells)
    return {"rows": rows, "merged": merged}


def _span(cell: Element) -> int:
    span = cell.find(f"{W}tcPr/{W}gridSpan")
    return max(int(span.get(f"{W}val", "1")), 1) if span is not None else 1


def _warnings(body: Element, parts: list[str]) -> list[Issue]:
    objects = [node for node in _nodes(body) if node.tag in OBJECTS
               and node.find(f".//{W}txbxContent") is None]  # fmt: skip
    warnings = []
    if objects:
        warnings.append(Issue(code="DOCX_OBJECTS_IGNORED", path="file",
                              params={"count": len(objects)}))  # fmt: skip
    if parts:
        warnings.append(Issue(code="DOCX_PARTS_IGNORED", path="file", params={"parts": parts}))
    return warnings
