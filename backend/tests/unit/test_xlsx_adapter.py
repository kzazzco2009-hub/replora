"""P14.2 the XLSX adapter (T14.2, T14.5, S-39): sheets, merged cells, formulas, dates, limits."""

import datetime as dt
import io
import zipfile

import pytest
from openpyxl import Workbook
from openpyxl.utils.datetime import CALENDAR_MAC_1904

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops import xlsx_adapter
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.xlsx_adapter import parse_xlsx

SOURCE = {"file": "orders.xlsx"}


def book(*sheets: tuple[str, list[list]], **options) -> bytes:
    workbook = Workbook()
    workbook.remove(workbook.active)
    for name, rows in sheets:
        sheet = workbook.create_sheet(name)
        for row in rows:
            sheet.append(row)
    for name, state in options.get("states", {}).items():
        workbook[name].sheet_state = state
    if options.get("epoch"):
        workbook.epoch = options["epoch"]
    for name, ranges in options.get("merged", {}).items():
        for cells in ranges:
            workbook[name].merge_cells(cells)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def codes(warnings) -> dict:
    return {w.code: w.params for w in warnings}


def test_values_become_canonical_strings():
    data = book(("Orders", [
        ["id", "amount", "rate", "when", "at", "paid", "note"],
        [1, 10.0, 0.0000001, dt.date(2026, 1, 2), dt.datetime(2026, 1, 2, 9, 30), True, "سلمى"],
        [2, 1234567.5, None, None, None, False, ""],
    ]))  # fmt: skip

    table, warnings = parse_xlsx(data, SOURCE)

    assert table.columns == ["id", "amount", "rate", "when", "at", "paid", "note"]
    assert table.rows == [
        ["1", "10", "0.0000001", "2026-01-02", "2026-01-02T09:30:00", "TRUE", "سلمى"],
        ["2", "1234567.5", "", "", "", "FALSE", ""],
    ]
    assert warnings == []
    assert table.lineage[1] == {"file": "orders.xlsx", "sheet": "Orders", "row": 3}


def test_the_1904_epoch_gives_the_same_dates():
    rows = [["when"], [dt.date(2026, 1, 2)]]

    table, _ = parse_xlsx(book(("S", rows), epoch=CALENDAR_MAC_1904), SOURCE)

    assert table.rows == [["2026-01-02"]]


def test_the_header_is_the_first_non_empty_row_and_empty_rows_are_skipped():
    table, _ = parse_xlsx(book(("S", [[], [None, None], ["id", "amount"], [], ["1", "2"]])), SOURCE)

    assert (table.columns, table.rows) == (["id", "amount"], [["1", "2"]])
    assert table.lineage[0]["row"] == 5


def test_values_beyond_the_header_widen_the_table_never_get_lost():
    table, _ = parse_xlsx(book(("S", [["id"], ["1", "extra"]])), SOURCE)

    assert (table.columns, table.rows) == (["id", ""], [["1", "extra"]])


def test_the_first_visible_sheet_is_read_and_the_others_are_reported():
    data = book(("Hidden", [["x"], [1]]), ("Orders", [["id"], [1]]), ("Notes", [["n"], ["a"]]),
                states={"Hidden": "hidden"})  # fmt: skip

    table, warnings = parse_xlsx(data, SOURCE)

    assert table.columns == ["id"]
    assert codes(warnings) == {"SHEETS_IGNORED": {"sheets": ["Hidden", "Notes"]}}


def test_a_sheet_can_be_chosen_by_name_even_a_hidden_one():
    data = book(("Orders", [["id"], [1]]), ("Hidden", [["x"], [2]]), states={"Hidden": "hidden"})

    table, warnings = parse_xlsx(data, SOURCE, sheet="Hidden")

    assert (table.columns, table.rows) == (["x"], [["2"]])
    assert codes(warnings) == {"SHEETS_IGNORED": {"sheets": ["Orders"]}}


def test_a_missing_sheet_names_the_ones_there_are():
    with pytest.raises(OperationError) as error:
        parse_xlsx(book(("Orders", [["id"]])), SOURCE, sheet="Payments")

    assert (error.value.code, error.value.params) == (
        "SHEET_NOT_FOUND", {"sheet": "Payments", "sheets": ["Orders"]},
    )  # fmt: skip


def test_formulas_are_read_as_cached_values_with_a_warning():
    data = book(("S", [["a", "b"], [2, "=A2*2"]]))  # openpyxl saves no cached value

    table, warnings = parse_xlsx(data, SOURCE)

    assert table.rows == [["2", ""]]
    assert codes(warnings)["SHEET_FORMULAS"] == {"count": 1, "cells": ["B2"], "uncached": 1}


def test_a_cached_formula_value_is_kept():
    data = with_cached_formula(book(("S", [["a", "b"], [2, "=A2*2"]])), "B2", "4")

    table, warnings = parse_xlsx(data, SOURCE)

    assert table.rows == [["2", "4"]]
    assert codes(warnings)["SHEET_FORMULAS"] == {"count": 1, "cells": ["B2"], "uncached": 0}


def with_cached_formula(data: bytes, ref: str, value: str) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as source, zipfile.ZipFile(out, "w") as target:
        for item in source.infolist():
            content = source.read(item)
            if item.filename == "xl/worksheets/sheet1.xml":
                old = f'<c r="{ref}"><f>A2*2</f><v /></c>'.encode()
                assert old in content
                content = content.replace(
                    old, f'<c r="{ref}"><f>A2*2</f><v>{value}</v></c>'.encode()
                )
            target.writestr(item, content)
    return out.getvalue()


def test_merged_cells_keep_the_value_top_left_with_a_warning():
    data = book(("S", [["id", "name"], ["1", "Salma"], ["2", None]]), merged={"S": ["B2:B3"]})

    table, warnings = parse_xlsx(data, SOURCE)

    assert table.rows == [["1", "Salma"], ["2", ""]]
    assert codes(warnings)["SHEET_MERGED"] == {"count": 1, "ranges": ["B2:B3"]}


def test_error_cells_become_empty_with_a_warning():
    table, warnings = parse_xlsx(book(("S", [["a", "b"], ["#N/A", 1], ["#DIV/0!", 2]])), SOURCE)

    assert table.rows == [["", "1"], ["", "2"]]
    assert codes(warnings)["SHEET_CELL_ERRORS"] == {"count": 2, "cells": ["A2", "A3"]}


@pytest.mark.parametrize(("rows", "code"), [
    ([], "SHEET_EMPTY"),
    ([[None], [None]], "SHEET_EMPTY"),
    ([["id", "id "], [1, 2]], "SHEET_DUPLICATE_HEADER"),
])  # fmt: skip
def test_empty_sheets_and_duplicate_headers_fail(rows, code):
    with pytest.raises(OperationError) as error:
        parse_xlsx(book(("S", rows)), SOURCE)

    assert error.value.code == code


def raw_book(rows: int, columns: int, dimension: str | None = None) -> bytes:
    """A minimal XLSX of numbers, written as XML: openpyxl takes ~15 s for a million cells."""
    cells = "".join(f"<c><v>{c}</v></c>" for c in range(columns))
    body = "".join(f'<row r="{r}">{cells}</row>' for r in range(1, rows + 1))
    ref = dimension or f"A1:{column_letter(columns)}{rows}"
    sheet = (f'<worksheet xmlns="{MAIN}"><dimension ref="{ref}"/><sheetData>{body}</sheetData>'
             "</worksheet>")  # fmt: skip
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in {**SKELETON, "xl/worksheets/sheet1.xml": sheet}.items():
            archive.writestr(name, content)
    return out.getvalue()


def column_letter(number: int) -> str:
    from openpyxl.utils import get_column_letter

    return get_column_letter(number)


MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006"
OOXML = "application/vnd.openxmlformats"
SKELETON = {
    "[Content_Types].xml": (
        f'<Types xmlns="{PKG}/content-types">'
        f'<Default Extension="rels" ContentType="{OOXML}-package.relationships+xml"/>'
        '<Override PartName="/xl/workbook.xml" '
        f'ContentType="{OOXML}-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" '
        f'ContentType="{OOXML}-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    ),
    "_rels/.rels": (
        f'<Relationships xmlns="{PKG}/relationships"><Relationship Id="r1" '
        f'Target="xl/workbook.xml" Type="{REL}/officeDocument"/></Relationships>'
    ),
    "xl/workbook.xml": (
        f'<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets>'
        '<sheet name="Big" sheetId="1" r:id="r1"/></sheets></workbook>'
    ),
    "xl/_rels/workbook.xml.rels": (
        f'<Relationships xmlns="{PKG}/relationships"><Relationship Id="r1" '
        f'Target="worksheets/sheet1.xml" Type="{REL}/worksheet"/></Relationships>'
    ),
}  # fmt: skip


def test_a_million_cells_pass():
    table, _ = parse_xlsx(raw_book(100_000, 10), SOURCE)

    assert len(table.rows) == 99_999
    assert len(table.columns) == 10


def test_a_million_and_one_cells_fail_before_reading():
    with pytest.raises(OperationError) as error:
        parse_xlsx(big_dimension(), SOURCE)

    assert (error.value.code, error.value.params) == ("SHEET_TOO_LARGE", {"limit": 1_000_000})


def big_dimension() -> bytes:
    """Two cells, but a dimension that claims 1,000,001: the declared size alone fails it."""
    return raw_book(2, 1, dimension="A1:A1000001")


def test_a_dimension_that_lies_loses_no_data():
    table, _ = parse_xlsx(raw_book(7, 3, dimension="A1:A1"), SOURCE)

    assert (len(table.columns), len(table.rows)) == (3, 6)


def test_a_dimension_that_lies_is_caught_while_reading(monkeypatch):
    monkeypatch.setattr(xlsx_adapter, "MAX_CELLS", 20)

    with pytest.raises(OperationError) as error:
        parse_xlsx(raw_book(7, 3, dimension="A1:A1"), SOURCE)

    assert (error.value.code, error.value.params) == ("SHEET_TOO_LARGE", {"limit": 20})


def test_the_operation_is_registered_with_its_params():
    file = Data(book(("Orders", [["id"], [1]])), "xlsx", {"file": "o.xlsx", "ops": []})

    result = HANDLERS["parse_xlsx", 1]({"file": file}, {"sheet": "Orders"})

    assert set(REGISTRY.get("parse_xlsx", 1).params_schema["properties"]) == {"sheet"}
    assert Table.from_data(result.outputs["table"]).lineage == [
        {"file": "o.xlsx", "sheet": "Orders", "row": 2, "ops": ["parse_xlsx@1"]},
    ]  # fmt: skip


def with_sheet_xml(data: bytes, change) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as source, zipfile.ZipFile(out, "w") as target:
        for item in source.infolist():
            content = source.read(item)
            if item.filename == "xl/worksheets/sheet1.xml":
                content = change(content)
            target.writestr(item, content)
    return out.getvalue()


XXE = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>'


@pytest.mark.parametrize("change", [
    lambda xml: XXE + xml[xml.find(b"<worksheet"):],
    lambda xml: xml[: len(xml) // 2],
])  # fmt: skip
def test_an_unsafe_or_damaged_sheet_fails_cleanly(change):
    data = with_sheet_xml(book(("S", [["a"], [1]])), change)

    with pytest.raises(OperationError) as error:
        parse_xlsx(data, SOURCE)

    assert error.value.code == "SHEET_INVALID"
