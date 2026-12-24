"""Operations v2 Step 1, code PR (e): `append_zip_tables` (#473 §9)."""

import io
import json
import zipfile

import openpyxl
import pytest

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.zip_tables import append_zip_tables

SOURCE = {"file": "bundle.zip", "file_id": "f1"}


def xlsx(rows) -> bytes:
    book = openpyxl.Workbook()
    for row in rows:
        book.active.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def archive(members: dict[str, bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as handle:
        for name, content in members.items():
            handle.writestr(name, content)
    return out.getvalue()


def run(members: dict[str, bytes], **params) -> tuple[Table, list]:
    return append_zip_tables(archive(members), SOURCE, params)


def test_tables_of_every_format_are_appended_in_natural_order():
    table, warnings = run({
        "part10.csv": b"id,amount\n10,100\n",
        "part2.json": json.dumps([{"id": "2", "amount": "20"}]).encode(),
        "part1.xlsx": xlsx([["id", "amount"], ["1", "10"]]),
        "dir/": b"",
    })  # fmt: skip
    assert table.columns == ["id", "amount"]
    assert table.rows == [["1", "10"], ["2", "20"], ["10", "100"]]
    assert [(s["member"], s["file_id"]) for s in table.lineage] == [
        ("part1.xlsx", "f1"), ("part2.json", "f1"), ("part10.csv", "f1")]  # fmt: skip
    assert warnings == []


def test_members_that_are_not_tables_are_skipped_and_named_by_their_bytes():
    table, warnings = run({
        "a.csv": b"id,amount\n1,10\n",
        "notes.txt": b"just a note\n",
        "photo.csv": b"\x89PNG\r\n\x1a\n0000",
        "b.dat": b"id,amount\n2,20\n",
    })  # fmt: skip
    assert table.rows == [["1", "10"], ["2", "20"]]
    found = [(w.code, w.params) for w in warnings]
    assert found == [("ZIP_MEMBERS_SKIPPED", {"count": 2, "names": ["notes.txt", "photo.csv"]})]


def test_pattern_picks_members_and_member_warnings_name_the_member():
    table, warnings = run({"2026/a.csv": b"id,amount\n1,10,extra\n", "2025/b.csv": b"x\n"},
                          pattern="2026/*.csv")  # fmt: skip
    assert table.rows == [["1", "10"]]
    assert [(w.code, w.params["member"]) for w in warnings] == [("CSV_ROW_RAGGED", "2026/a.csv")]


def test_columns_must_match():
    with pytest.raises(OperationError) as error:
        run({"a.csv": b"id,amount\n1,2\n", "b.csv": b"id,total\n1,2\n"})
    assert error.value.code == "COLUMNS_DIFFER"


@pytest.mark.parametrize(
    ("members", "params"),
    [({"notes.txt": b"hello\n"}, {}), ({"a.csv": b"id,x\n1,2\n"}, {"pattern": "*.xlsx"})],
)
def test_no_table_at_all_fails(members, params):
    with pytest.raises(OperationError) as error:
        run(members, **params)
    assert error.value.code == "ZIP_NO_TABLES"


def test_the_appended_result_is_capped(monkeypatch):
    monkeypatch.setattr("app.ops.table.MAX_CELLS", 5)
    with pytest.raises(OperationError) as error:
        run({"a.csv": b"id,amount\n1,10\n", "b.csv": b"id,amount\n2,20\n3,30\n"})
    assert error.value.code == "TABLE_TOO_LARGE"


def test_the_handler_is_registered_and_stamps_the_lineage():
    assert REGISTRY.get("append_zip_tables", 1).params_schema["required"] == []
    data = Data(archive({"a.csv": b"id,x\n1,2\n"}), "zip", {**SOURCE, "ops": ["upload@1"]})
    out = Table.from_data(HANDLERS["append_zip_tables", 1]({"archive": data}, {}).outputs["table"])
    assert out.lineage == [{**SOURCE, "member": "a.csv", "row": 2,
                            "ops": ["upload@1", "append_zip_tables@1"]}]  # fmt: skip
