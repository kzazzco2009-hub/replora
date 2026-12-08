"""The text document artifact (P15, formats_b_design.md decision 2): blocks of text and tables.

A block is a PDF page's text, a DOCX paragraph or a slide's text; it names where it came from
(`page`, `paragraph` or `slide`) and may carry a `style` (`heading`, `list`). Text keeps the
file's logical order. A table is `{"rows": [[cell, ...], ...], "merged": ["R1C2", ...]}`: merged
cells hold `""` and are named, so the loss is reported. On the engine's ports a document travels
as JSON, format `document`.
"""

import json
import zipfile
from dataclasses import dataclass, field
from typing import Any

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.core.validation import Issue
from app.ops.table import Table

VERSION = 1
LISTED = 20
MAX_PART_BYTES = 20 * 2**20
"""S-13: the ZIP limits allow 200 MiB of XML; as a tree it can cost about 19 times its size."""


def read_part(archive: zipfile.ZipFile, name: str) -> bytes:
    """One XML part of a DOCX or PPTX, refused as `DOCUMENT_TOO_LARGE` over `MAX_PART_BYTES`."""
    with archive.open(name) as part:
        content = part.read(MAX_PART_BYTES + 1)
    if len(content) > MAX_PART_BYTES:
        raise OperationError("DOCUMENT_TOO_LARGE", limit=MAX_PART_BYTES // 2**20)
    return content


@dataclass
class Document:
    blocks: list[dict[str, Any]]
    tables: list[dict[str, Any]] = field(default_factory=list)
    source: dict[str, Any] = field(default_factory=dict)
    """The file's lineage (`file`, `file_id`, ZIP `member`, `ops`)."""

    def to_data(self) -> Data:
        body = {"version": VERSION, "blocks": self.blocks, "tables": self.tables,
                "source": self.source}  # fmt: skip
        return Data(json.dumps(body, ensure_ascii=False, sort_keys=True).encode(), "document")

    @classmethod
    def from_data(cls, data: Data) -> Document:
        body = json.loads(data.content)
        return cls(body["blocks"], body["tables"], body["source"])


def table_of(
    entry: dict[str, Any], location: dict[str, Any], source: dict[str, Any]
) -> tuple[Table, list[Issue]]:
    """One document or slide table as a `Table`: the first row is the header (P15.2, P15.3).

    Each row's lineage is the file's, plus `location` (`table`, `slide`) and its row number in
    the table (the header is row 1). Short rows are padded; extra cells get `column_N` names.
    """
    header, *rows = entry["rows"] or [[]]
    width = max(len(row) for row in entry["rows"] or [[]])
    columns = [name.strip() for name in header] + [
        f"column_{n}" for n in range(len(header) + 1, width + 1)
    ]
    duplicates = sorted({name for name in columns if columns.count(name) > 1})
    if duplicates:
        raise OperationError("TABLE_DUPLICATE_HEADER", columns=duplicates)
    base = {k: v for k, v in source.items() if k != "ops"}
    lineage = [{**base, **location, "row": number, "ops": list(source.get("ops", []))}
               for number in range(2, len(rows) + 2)]  # fmt: skip
    padded = [row + [""] * (width - len(row)) for row in rows]
    merged = entry["merged"]
    warnings = [Issue(code="TABLE_MERGED_CELLS", path="table", params={"cells": merged[:LISTED]})]
    return Table(columns, padded, lineage), warnings if merged else []


def lines_of(document: Document) -> Table:
    """One row per block: where it came from (`page`, `paragraph` or `slide`) and its text.

    OCR blocks also name their `line` and carry a `confidence` column (P16.2).
    """
    if not document.blocks:
        raise OperationError("DOCUMENT_EMPTY")
    where = next(key for key in ("page", "paragraph", "slide") if key in document.blocks[0])
    keys = [where, "line"] if "line" in document.blocks[0] else [where]
    extra = ["confidence"] if "confidence" in document.blocks[0] else []
    base = {k: v for k, v in document.source.items() if k != "ops"}
    ops = list(document.source.get("ops", []))
    lineage = [{**base, **{k: block[k] for k in keys}, "ops": ops} for block in document.blocks]
    rows = [[*(str(block[k]) for k in keys), block["text"], *(str(block[k]) for k in extra)]
            for block in document.blocks]  # fmt: skip
    return Table([*keys, "text", *extra], rows, lineage)
