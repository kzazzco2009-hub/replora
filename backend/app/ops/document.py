"""The text document artifact (P15, formats_b_design.md decision 2): blocks of text and tables.

A block is a PDF page's text, a DOCX paragraph or a slide's text; it names where it came from
(`page`, `paragraph` or `slide`) and may carry a `style` (`heading`, `list`). Text keeps the
file's logical order. On the engine's ports it travels as JSON, format `document`.
"""

import json
from dataclasses import dataclass, field
from typing import Any

from app.core.engine.store import Data

VERSION = 1


@dataclass
class Document:
    blocks: list[dict[str, Any]]
    tables: list[list[list[str]]] = field(default_factory=list)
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
