"""P14.5 the XLSX writer (T14.6, S-37): a table to one sheet of text cells, never formulas."""

import io
import zipfile

from openpyxl import load_workbook

from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.xlsx_adapter import parse_xlsx

TABLE = Table(["id", "note", "amount"],
              [["O-1", "=HYPERLINK(\"http://x\")", "10"], ["O-2", "سلمى", "+1"],
               ["O-3", "@SUM(A1)", "-2"]],
              [{"row": 2}, {"row": 3}, {"row": 4}])  # fmt: skip


def export(table: Table):
    result = HANDLERS["export_xlsx", 1]({"table": table.to_data()}, {})
    return result.outputs["file"], result.warnings


def test_the_table_is_one_sheet_of_text_cells():
    file, warnings = export(TABLE)
    sheet = load_workbook(io.BytesIO(file.content)).active

    assert file.format == "xlsx"
    assert [[cell.value for cell in row] for row in sheet.iter_rows()] == [
        TABLE.columns, *TABLE.rows,
    ]  # fmt: skip
    assert {cell.data_type for row in sheet.iter_rows() for cell in row} == {"s"}
    assert all(cell.quotePrefix for row in sheet.iter_rows() for cell in row)
    assert warnings == []


def test_formula_text_is_never_a_formula():
    file, _ = export(TABLE)
    xml = zipfile.ZipFile(io.BytesIO(file.content)).read("xl/worksheets/sheet1.xml")

    assert b"<f>" not in xml and b"<f " not in xml
    assert b"=HYPERLINK" in xml


def test_it_reads_back_unchanged():
    file, _ = export(TABLE)

    table, warnings = parse_xlsx(file.content, {})

    assert (table.columns, table.rows, warnings) == (TABLE.columns, TABLE.rows, [])


def test_characters_an_xlsx_cannot_hold_are_removed_and_reported():
    table = Table(["a", "b"], [["ok", "bell\x07here"], ["tab\tkept", "\x00"]], [{}, {}])

    file, warnings = export(table)
    sheet = load_workbook(io.BytesIO(file.content)).active

    assert [[c.value for c in row] for row in sheet.iter_rows(min_row=2)] == [
        ["ok", "bellhere"], ["tab\tkept", None],
    ]  # fmt: skip
    assert [(w.code, w.params) for w in warnings] == [
        ("XLSX_CHARACTERS_REMOVED", {"count": 2, "cells": ["B2", "B3"]}),
    ]  # fmt: skip


def test_the_operation_is_registered():
    contract = REGISTRY.get("export_xlsx", 1)

    assert [port.name for port in contract.inputs] == ["table"]
    assert [(p.name, p.artifact_type) for p in contract.outputs] == [("file", "OutputFile")]
    assert contract.params_schema["properties"] == {}


def test_an_empty_table_still_has_its_header():
    file, _ = export(Table(["id"], [], []))

    assert [[c.value for c in r] for r in load_workbook(io.BytesIO(file.content)).active.rows] == [
        ["id"]
    ]
