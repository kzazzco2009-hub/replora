"""The XLSX writer (P14.5, T14.6, S-37): a table to one sheet whose cells are all text.

Every cell is an inline string with Excel's quote prefix, so `=`, `+`, `-` and `@` text is never a
formula, and the value is written exactly (no `'` added, unlike CSV). Control characters that the
format can't hold are removed, and each cell that lost one is reported.
"""

import io

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.utils import get_column_letter

from app.ops.sheet import listed
from app.ops.table import Table


def write_xlsx(table: Table) -> tuple[bytes, list[str]]:
    """The workbook, and the cells (`B2`) that lost characters."""
    book = Workbook(write_only=True)
    sheet = book.create_sheet("Data")
    cleaned: list[str] = []
    for r, values in enumerate([table.columns, *table.rows], start=1):
        sheet.append([_cell(sheet, value, f"{get_column_letter(c)}{r}", cleaned)
                      for c, value in enumerate(values, start=1)])  # fmt: skip
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue(), cleaned


def _cell(sheet, value: str, ref: str, cleaned: list[str]) -> WriteOnlyCell:
    text = ILLEGAL_CHARACTERS_RE.sub("", value)
    if text != value:
        cleaned.append(ref)
    cell = WriteOnlyCell(sheet, value=text or None)
    cell.data_type, cell.quotePrefix = "s", True
    return cell


def removed_params(cleaned: list[str]) -> dict:
    return {"count": len(cleaned), "cells": listed(cleaned)}
