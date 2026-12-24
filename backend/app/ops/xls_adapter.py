"""The XLS adapter (P14.3): one sheet of a legacy (BIFF) workbook to a `Table`, losses reported.

`xlrd` reads the saved values only, so nothing is ever evaluated (S-39). It doesn't say which cells
were formulas, so the sheet's own BIFF records are walked for `FORMULA` records. Merged ranges
need `formatting_info`. A damaged or password-protected file fails as `SHEET_INVALID`.
"""

import struct
from typing import Any

import xlrd
from xlrd.compdoc import CompDocError

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.sheet import build_table, cell_text, listed
from app.ops.table import Table

MAX_CELLS = 1_000_000
FORMULA, EOF = 0x0006, 0x000A


def parse_xls(data: bytes, source: dict[str, Any],
              sheet: str | None = None) -> tuple[Table, list[Issue]]:  # fmt: skip
    try:
        book = xlrd.open_workbook(file_contents=data, on_demand=True, formatting_info=True)
    except (xlrd.XLRDError, CompDocError, struct.error) as error:
        raise OperationError("SHEET_INVALID") from error
    try:
        return _parse(book, source, sheet)
    finally:
        book.release_resources()


def _parse(book, source, sheet: str | None) -> tuple[Table, list[Issue]]:
    names = book.sheet_names()
    index = _chosen(book, names, sheet)
    worksheet = book.sheet_by_index(index)
    if worksheet.nrows * worksheet.ncols > MAX_CELLS:
        raise OperationError("SHEET_TOO_LARGE", limit=MAX_CELLS)
    errors: list[str] = []
    rows = [(r + 1, [_text(book, worksheet, r, c, errors) for c in range(worksheet.ncols)])
            for r in range(worksheet.nrows)]  # fmt: skip
    table = build_table(rows, source, names[index])
    formulas = _formulas(book, index)
    uncached = sum(1 for r, c in formulas if worksheet.cell_type(r, c) in EMPTY_TYPES
                   or worksheet.cell_value(r, c) == "")  # fmt: skip
    found = {
        "SHEETS_IGNORED": {"sheets": [name for name in names if name != names[index]]},
        "SHEET_FORMULAS": {"count": len(formulas), "cells": listed([_ref(*rc) for rc in formulas]),
                           "uncached": uncached},
        "SHEET_MERGED": {"count": len(worksheet.merged_cells),
                         "ranges": listed([_range(*m) for m in worksheet.merged_cells])},
        "SHEET_CELL_ERRORS": {"count": len(errors), "cells": listed(errors)},
    }  # fmt: skip
    counted = {"SHEETS_IGNORED": "sheets"}
    return table, [Issue(code=code, path="file", params=params) for code, params in found.items()
                   if params[counted.get(code, "count")]]  # fmt: skip


EMPTY_TYPES = {xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK}


def _chosen(book, names: list[str], sheet: str | None) -> int:
    if sheet is None:
        return next(i for i in range(book.nsheets) if book.sheet_by_index(i).visibility == 0)
    if sheet not in names:
        raise OperationError("SHEET_NOT_FOUND", sheet=sheet, sheets=names)
    return names.index(sheet)


def _text(book, worksheet, r: int, c: int, errors: list[str]) -> str:
    kind, value = worksheet.cell_type(r, c), worksheet.cell_value(r, c)
    if kind == xlrd.XL_CELL_ERROR:
        errors.append(_ref(r, c))
        return ""
    if kind == xlrd.XL_CELL_DATE:
        return cell_text(xlrd.xldate_as_datetime(value, book.datemode))
    if kind == xlrd.XL_CELL_BOOLEAN:
        return cell_text(bool(value))
    return cell_text(value or None)


def _formulas(book, index: int) -> list[tuple[int, int]]:
    """`(row, column)` of each FORMULA record in the sheet's BIFF substream."""
    mem, at, found = book.mem, book._sh_abs_posn[index], []
    while at + 4 <= len(mem):
        record, size = struct.unpack_from("<HH", mem, at)
        if record == FORMULA:
            found.append(struct.unpack_from("<HH", mem, at + 4))
        if record == EOF:
            break
        at += 4 + size
    return found


def _ref(r: int, c: int) -> str:
    from openpyxl.utils import get_column_letter  # loads only when needed (NFR-13)

    return f"{get_column_letter(c + 1)}{r + 1}"


def _range(rlo: int, rhi: int, clo: int, chi: int) -> str:
    return f"{_ref(rlo, clo)}:{_ref(rhi - 1, chi - 1)}"
