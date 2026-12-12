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
