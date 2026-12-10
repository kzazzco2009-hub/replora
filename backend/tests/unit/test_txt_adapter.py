"""P14.1 the TXT adapter (T14.1): encodings, mixed line endings, a huge single line, both modes."""

import pytest

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.txt_adapter import parse_txt

SOURCE = {"file": "notes.txt"}
TEXT = "أول سطر\nsecond line\n"


@pytest.mark.parametrize("data", [
    TEXT.encode(),
    TEXT.encode("utf-8-sig"),
    TEXT.encode("utf-16"),
    TEXT.encode("utf-16-be").join([b"\xfe\xff", b""]),
    TEXT.encode("utf-32"),
    TEXT.encode("cp1256"),
])  # fmt: skip
def test_the_encodings_all_read_the_same(data):
    table, warnings = parse_txt(data, SOURCE)

    assert (table.columns, table.rows, warnings) == (["line"], [["أول سطر"], ["second line"]], [])


def test_mixed_line_endings_each_end_a_line_and_blank_lines_are_kept():
    table, _ = parse_txt(b"one\r\ntwo\rthree\n\nfive", SOURCE)

    assert table.rows == [["one"], ["two"], ["three"], [""], ["five"]]
    assert [row["line"] for row in table.lineage] == [1, 2, 3, 4, 5]
    assert table.lineage[0] == {"file": "notes.txt", "line": 1}


def test_a_huge_single_line_is_one_row():
    line = "x" * 5_000_000

    table, _ = parse_txt(line.encode(), SOURCE)

    assert table.rows == [[line]]


@pytest.mark.parametrize("data", [b"", b"  \r\n\t\n", "\n".encode("utf-16")])
def test_an_empty_text_fails(data):
    with pytest.raises(OperationError) as error:
        parse_txt(data, SOURCE)

    assert error.value.code == "TXT_EMPTY"


@pytest.mark.parametrize(("delimiter", "data"), [
    (None, b"id|amount\n1|10\n"),
    ("|", b"id|amount\n1|10\n"),
    (";", "id;amount\r\n1;10\r\n".encode("utf-16")),
])  # fmt: skip
def test_delimited_mode_reads_columns(delimiter, data):
    params = {"delimiter": delimiter} if delimiter else {}
    if delimiter is None:
        data = data.replace(b"|", b"\t")

    table, _ = parse_txt(data, SOURCE, mode="delimited", **params)

    assert (table.columns, table.rows) == (["id", "amount"], [["1", "10"]])


def test_delimited_mode_reports_ragged_rows_like_csv():
    _, warnings = parse_txt(b"id,amount\n1\n", SOURCE, mode="delimited", delimiter=",")

    assert [w.code for w in warnings] == ["CSV_ROW_RAGGED"]


def test_the_operation_is_registered_with_its_params():
    contract = REGISTRY.get("parse_txt", 1)
    file = Data(b"a\nb\n", "txt", {"file": "n.txt", "ops": ["extract_member@1"]})

    result = HANDLERS["parse_txt", 1]({"file": file}, {"mode": "lines"})

    assert set(contract.params_schema["properties"]) == {"mode", "delimiter"}
    assert Table.from_data(result.outputs["table"]).lineage[0] == {
        "file": "n.txt", "line": 1, "ops": ["extract_member@1", "parse_txt@1"],
    }  # fmt: skip
