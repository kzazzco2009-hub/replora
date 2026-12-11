"""S-13 memory guard: a CSV, TXT, JSON or XML table over `MAX_CELLS` fails as `TABLE_TOO_LARGE`,
like a sheet over its cap (`SHEET_TOO_LARGE`), before it is built. The cap is patched small here;
`scripts/memory/peak.py` measures the real one."""

import json

import pytest

from app.core.engine.executor import OperationError
from app.ops import table, xml_adapter
from app.ops.csv_adapter import parse_csv
from app.ops.json_adapter import parse_json
from app.ops.txt_adapter import parse_txt
from app.ops.xml_adapter import parse_xml

SOURCE = {"file_id": "f", "name": "n"}
CAP = 6  # cells


def csv_file(rows: int) -> bytes:
    return ("a,b\n" + "1,2\n" * rows).encode()


def json_file(rows: int) -> bytes:
    return json.dumps([{"a": "1", "b": "2"}] * rows).encode()


def xml_file(rows: int) -> bytes:
    return ("<rows>" + "<r><a>1</a><b>2</b></r>" * rows + "</rows>").encode()


CASES = [  # (name, file of `rows` rows, parse, columns per row)
    ("csv", csv_file, lambda data: parse_csv(data, SOURCE), 2),
    ("txt", lambda rows: ("line\n" * rows).encode(), lambda data: parse_txt(data, SOURCE), 1),
    ("txt delimited", csv_file, lambda data: parse_txt(data, SOURCE, "delimited"), 2),
    ("json", json_file, lambda data: parse_json(data, SOURCE), 2),
    ("xml", xml_file, lambda data: parse_xml(data, SOURCE), 2),
]


@pytest.fixture(autouse=True)
def small_cap(monkeypatch):
    monkeypatch.setattr(table, "MAX_CELLS", CAP)


@pytest.mark.parametrize(("name", "build", "parse", "width"), CASES, ids=[c[0] for c in CASES])
def test_a_table_at_the_cap_is_read(name, build, parse, width):
    parsed, _ = parse(build(CAP // width))

    assert len(parsed.rows) * len(parsed.columns) == CAP


@pytest.mark.parametrize(("name", "build", "parse", "width"), CASES, ids=[c[0] for c in CASES])
def test_a_table_over_the_cap_fails_with_the_limit(name, build, parse, width):
    with pytest.raises(OperationError) as failed:
        parse(build(CAP // width + 1))

    assert (failed.value.code, failed.value.params) == ("TABLE_TOO_LARGE", {"limit": CAP})


def test_an_xml_file_with_too_many_tags_fails_before_it_is_parsed(monkeypatch):
    """A tree of millions of elements costs over 1 GiB to build (measured), so it is refused
    from the tag count: a table at the cap has at most 4 tags per cell (record and field)."""
    monkeypatch.setattr(xml_adapter, "_root", lambda data: pytest.fail("parsed"))
    with pytest.raises(OperationError) as failed:
        parse_xml(b"<rows>" + b"<r/>" * (4 * (CAP + 1)) + b"</rows>", SOURCE)

    assert failed.value.code == "TABLE_TOO_LARGE"


def test_carriage_returns_count_as_line_breaks():
    with pytest.raises(OperationError) as failed:
        parse_txt(b"x" + b"\rx" * CAP, SOURCE)

    assert failed.value.code == "TABLE_TOO_LARGE"
