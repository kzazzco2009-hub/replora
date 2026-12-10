"""P15.5 `text_lines`: a document's blocks as rows, so text reaches the table operations."""

import pytest

from app.core.engine.executor import OperationError
from app.ops.document import Document
from app.ops.registry import HANDLERS
from app.ops.table import Table

SOURCE = {"file": "deck.pptx", "file_id": "f-3", "ops": ["parse_pptx@1", "presentation_text@1"]}


def test_each_block_is_a_row_named_by_where_it_came_from():
    document = Document([{"slide": 1, "text": "Q1\nSales up"}, {"slide": 3, "text": "Thanks"}],
                        source=SOURCE)  # fmt: skip

    result = HANDLERS["text_lines", 1]({"text": document.to_data()}, {})

    table = Table.from_data(result.outputs["table"])
    assert (table.columns, table.rows) == (
        ["slide", "text"],
        [["1", "Q1\nSales up"], ["3", "Thanks"]],
    )
    assert table.lineage[1] == {"file": "deck.pptx", "file_id": "f-3", "slide": 3,
                                "ops": [*SOURCE["ops"], "text_lines@1"]}  # fmt: skip


def test_a_document_without_blocks_is_empty():
    with pytest.raises(OperationError) as error:
        HANDLERS["text_lines", 1]({"text": Document([], source=SOURCE).to_data()}, {})

    assert error.value.code == "DOCUMENT_EMPTY"


def test_ocr_lines_keep_their_line_number_and_confidence():
    """P16.2 (ocr_design.md decision 6): one row per line; the review can sort by confidence."""
    source = {"file": "scan.png", "file_id": "f-4", "ops": ["ocr@1"]}
    blocks = [{"page": 1, "line": 1, "text": "Total 9.50", "confidence": 0.912},
              {"page": 2, "line": 1, "text": "رقم 7", "confidence": 0.61}]  # fmt: skip

    result = HANDLERS["text_lines", 1]({"text": Document(blocks, source=source).to_data()}, {})

    table = Table.from_data(result.outputs["table"])
    assert (table.columns, table.rows) == (
        ["page", "line", "text", "confidence"],
        [["1", "1", "Total 9.50", "0.912"], ["2", "1", "رقم 7", "0.61"]],
    )
    assert table.lineage[1] == {"file": "scan.png", "file_id": "f-4", "page": 2, "line": 1,
                                "ops": ["ocr@1", "text_lines@1"]}  # fmt: skip
