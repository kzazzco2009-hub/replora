"""The DOCX adapter (P15.2): paragraphs and tables from `word/document.xml`, read with `defusedxml`.

No `python-docx` (formats_b_design.md, Dependencies): a DOCX is a ZIP of XML, and only the body
is needed. Paragraphs come in body order with their number among the body's paragraphs; text
boxes are read into their paragraph, deleted (tracked) text is not. Tables keep their cells,
merged cells padded with `""`. Nothing is lost silently: embedded objects and the parts not read
(headers, footers, notes, comments) are warnings (S-42).
"""

import io
import re
import zipfile
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.zip_safety import check_workbook
from app.ops.document import Document

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
IGNORED_PARTS = re.compile(r"^word/(header|footer|footnotes|endnotes|comments)\d*\.xml$")
OBJECTS = {f"{W}object", f"{W}pict", f"{W}drawing"}


def parse_docx(data: bytes, source: dict[str, Any]) -> tuple[Document, list[Issue]]:
    try:
        if check_workbook(data):
            raise OperationError("DOCUMENT_INVALID")
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            body = _xml(archive.read("word/document.xml")).find(f"{W}body")
            parts = sorted({match[1] for name in archive.namelist()
                            if (match := IGNORED_PARTS.match(name))
                            and _text(_xml(archive.read(name))).strip()})  # fmt: skip
    except (zipfile.BadZipFile, KeyError, ParseError, DefusedXmlException) as error:
        raise OperationError("DOCUMENT_INVALID") from error
    if body is None:
        raise OperationError("DOCUMENT_INVALID")
    blocks, tables = _body(body)
    if not blocks and not any(cell for t in tables for row in t["rows"] for cell in row):
        raise OperationError("DOCUMENT_EMPTY")
    return Document(blocks, tables, source), _warnings(body, parts)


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
    """Body paragraphs and tables in order; content controls (`sdt`) are opened."""
    for child in element:
        if child.tag in {f"{W}p", f"{W}tbl"}:
            yield child
        elif child.tag in {f"{W}sdt", f"{W}sdtContent"}:
            yield from _children(child)


def _text(element: Element) -> str:
    parts = []
    for node in element.iter():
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
    rows, merged = [], []
    for r, row in enumerate(table.findall(f"{W}tr"), 1):
        cells = []
        for cell in row.findall(f"{W}tc"):
            continued = cell.find(f"{W}tcPr/{W}vMerge")
            if continued is not None and continued.get(f"{W}val") != "restart":
                merged.append(f"R{r}C{len(cells) + 1}")
                cells.append("")
            else:
                cells.append("\n".join(_text(p) for p in cell.findall(f"{W}p")))
            span = cell.find(f"{W}tcPr/{W}gridSpan")
            for _ in range(int(span.get(f"{W}val", "1")) - 1 if span is not None else 0):
                merged.append(f"R{r}C{len(cells) + 1}")
                cells.append("")
        rows.append(cells)
    return {"rows": rows, "merged": merged}


def _warnings(body: Element, parts: list[str]) -> list[Issue]:
    objects = [node for node in body.iter() if node.tag in OBJECTS
               and node.find(f".//{W}txbxContent") is None]  # fmt: skip
    warnings = []
    if objects:
        warnings.append(Issue(code="DOCX_OBJECTS_IGNORED", path="file",
                              params={"count": len(objects)}))  # fmt: skip
    if parts:
        warnings.append(Issue(code="DOCX_PARTS_IGNORED", path="file", params={"parts": parts}))
    return warnings
