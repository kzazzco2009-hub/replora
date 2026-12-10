"""P14.3 the XLS adapter (T14.3, T14.5): legacy workbooks, losses reported, bad files clean."""

import datetime as dt
import io
import struct

import pytest
import xlwt

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops import xls_adapter
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.xls_adapter import parse_xls

SOURCE = {"file": "orders.xls"}
DATE = xlwt.easyxf(num_format_str="YYYY-MM-DD")
STAMP = xlwt.easyxf(num_format_str="YYYY-MM-DD HH:MM")


def book(*sheets: tuple[str, list[list]], hidden=(), build=None) -> bytes:
    workbook = xlwt.Workbook()
    for name, rows in sheets:
        sheet = workbook.add_sheet(name)
        sheet.visibility = int(name in hidden)
        for r, row in enumerate(rows):
            for c, value in enumerate(row):
                write(sheet, r, c, value)
        if build:
            build(name, sheet)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def write(sheet, r: int, c: int, value) -> None:
    if value is None:
        return
    if isinstance(value, dt.datetime):
        sheet.write(r, c, value, STAMP)
    elif isinstance(value, dt.date):
        sheet.write(r, c, value, DATE)
    else:
        sheet.write(r, c, value)


def codes(warnings) -> dict:
    return {w.code: w.params for w in warnings}


def test_a_legacy_workbook_reads_as_canonical_strings():
    data = book(("Orders", [
        ["id", "amount", "when", "at", "paid", "name"],
        [1, 10.5, dt.date(2026, 1, 2), dt.datetime(2026, 1, 2, 9, 30), True, "سلمى"],
    ]))  # fmt: skip

    table, warnings = parse_xls(data, SOURCE)

    assert table.columns == ["id", "amount", "when", "at", "paid", "name"]
    assert table.rows == [["1", "10.5", "2026-01-02", "2026-01-02T09:30:00", "TRUE", "سلمى"]]
    assert table.lineage == [{"file": "orders.xls", "sheet": "Orders", "row": 2}]
    assert warnings == []


def test_the_first_visible_sheet_is_read_and_the_others_are_reported():
    data = book(("Hidden", [["x"], [1]]), ("Orders", [["id"], [2]]), hidden={"Hidden"})

    table, warnings = parse_xls(data, SOURCE)

    assert (table.columns, table.rows) == (["id"], [["2"]])
    assert codes(warnings) == {"SHEETS_IGNORED": {"sheets": ["Hidden"]}}


def test_a_sheet_is_chosen_by_name_and_a_missing_one_names_the_others():
    data = book(("Orders", [["id"], [1]]), ("Payments", [["ref"], ["P-1"]]))

    table, _ = parse_xls(data, SOURCE, sheet="Payments")
    with pytest.raises(OperationError) as error:
        parse_xls(data, SOURCE, sheet="Refunds")

    assert table.rows == [["P-1"]]
    assert (error.value.code, error.value.params) == (
        "SHEET_NOT_FOUND", {"sheet": "Refunds", "sheets": ["Orders", "Payments"]},
    )  # fmt: skip


def test_formulas_merged_cells_and_errors_are_each_reported():
    def extras(name, sheet):
        sheet.write(1, 1, xlwt.Formula("A2*2"))  # xlwt saves no cached value
        sheet.write_merge(2, 3, 0, 0, "merged")
        sheet.row(4).set_cell_error(1, "#DIV/0!")

    data = book(("S", [["a", "b"], [2], [], [None, "x"], [5]]), build=extras)

    table, warnings = parse_xls(data, SOURCE)

    assert table.rows == [["2", ""], ["merged", ""], ["", "x"], ["5", ""]]
    assert codes(warnings) == {
        "SHEET_FORMULAS": {"count": 1, "cells": ["B2"], "uncached": 1},
        "SHEET_MERGED": {"count": 1, "ranges": ["A3:A4"]},
        "SHEET_CELL_ERRORS": {"count": 1, "cells": ["B5"]},
    }


@pytest.mark.parametrize(("rows", "code"), [
    ([], "SHEET_EMPTY"),
    ([["id", " id"], [1, 2]], "SHEET_DUPLICATE_HEADER"),
])  # fmt: skip
def test_empty_sheets_and_duplicate_headers_fail(rows, code):
    with pytest.raises(OperationError) as error:
        parse_xls(book(("S", rows)), SOURCE)

    assert error.value.code == code


def test_a_sheet_over_the_cell_limit_fails(monkeypatch):
    monkeypatch.setattr(xls_adapter, "MAX_CELLS", 5)

    with pytest.raises(OperationError) as error:
        parse_xls(book(("S", [["a", "b"], [1, 2], [3, 4]])), SOURCE)

    assert (error.value.code, error.value.params) == ("SHEET_TOO_LARGE", {"limit": 5})


def corrupted() -> bytes:
    data = bytearray(book(("S", [["a"], [1]])))
    data[600:700] = b"\xff" * 100
    return bytes(data)


def password_protected() -> bytes:
    data = bytearray(book(("S", [["a"], [1]])))
    after_bof = data.find(b"\x09\x08\x10\x00\x00\x06") + 4 + 16
    data[after_bof : after_bof + 2] = struct.pack("<H", 0x2F)  # FILEPASS
    return bytes(data)


@pytest.mark.parametrize("data", [
    corrupted(), password_protected(), b"\xd0\xcf\x11\xe0" + b"\0" * 600, b"not a workbook",
])  # fmt: skip
def test_bad_files_fail_cleanly(data):
    with pytest.raises(OperationError) as error:
        parse_xls(data, SOURCE)

    assert error.value.code == "SHEET_INVALID"


def test_the_operation_is_registered_with_its_params():
    file = Data(book(("Orders", [["id"], [1]])), "xls", {"file": "o.xls", "ops": []})

    result = HANDLERS["parse_xls", 1]({"file": file}, {"sheet": "Orders"})

    assert set(REGISTRY.get("parse_xls", 1).params_schema["properties"]) == {"sheet"}
    assert Table.from_data(result.outputs["table"]).lineage == [
        {"file": "o.xls", "sheet": "Orders", "row": 2, "ops": ["parse_xls@1"]},
    ]  # fmt: skip
