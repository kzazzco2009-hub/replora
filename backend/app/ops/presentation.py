"""The presentation artifact (P15.3, formats_b_design.md decision 2): slides in show order.

Each slide is `{"slide", "title", "texts", "notes", "tables"}`; tables are shaped as in
`app.ops.document`. On the engine's ports a presentation travels as JSON, format `presentation`.
"""

import json
from dataclasses import dataclass, field
from typing import Any

from app.core.engine.store import Data
from app.ops.document import Document

VERSION = 1


@dataclass
class Presentation:
    slides: list[dict[str, Any]]
    source: dict[str, Any] = field(default_factory=dict)
    """The file's lineage (`file`, `file_id`, ZIP `member`, `ops`)."""

    def to_data(self) -> Data:
        body = {"version": VERSION, "slides": self.slides, "source": self.source}
        return Data(json.dumps(body, ensure_ascii=False, sort_keys=True).encode(), "presentation")

    @classmethod
    def from_data(cls, data: Data) -> Presentation:
        body = json.loads(data.content)
        return cls(body["slides"], body["source"])


def text_document(deck: Presentation) -> Document:
    """One block per slide with text: its title, texts and notes, in that order."""
    texts = [(s["slide"], "\n".join(filter(None, [s["title"], *s["texts"], s["notes"]])))
             for s in deck.slides]  # fmt: skip
    blocks = [{"slide": number, "text": text} for number, text in texts if text]
    return Document(blocks, source=deck.source)
