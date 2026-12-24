"""The XLSX adapter (P14.2, S-39): one sheet to a `Table`, every loss reported.

`openpyxl` reads the workbook read-only with cached values, so nothing is ever evaluated. Read-only
mode doesn't see formulas or merged ranges, so one streaming pass over the sheet's XML (with
`defusedxml`) finds them. A sheet over `MAX_CELLS` fails, first by its declared size, then by
counting while reading. The declared size can lie, and read-only mode would stop at it and drop the
rest silently, so it is reset before reading. A damaged workbook, or a part with a DTD or entities
(S-38), fails as `SHEET_INVALID`.
"""

import io
import zipfile
from collections.abc import Iterator
from typing import Any

from defusedxml.ElementTree import ParseError, iterparse

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.sheet import build_table, cell_text, listed
from app.ops.table import Table

MAX_CELLS = 1_000_000
MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def parse_xlsx(data: bytes, source: dict[str, Any],
               sheet: str | None = None) -> tuple[Table, list[Issue]]:  # fmt: skip
    try:
        return _parse(data, source, sheet)
    except (ValueError, KeyError, ParseError, zipfile.BadZipFile) as error:
        raise OperationError("SHEET_INVALID") from error


def _parse(data: bytes, source: dict[str, Any], sheet: str | None) -> tuple[Table, list[Issue]]:
    from openpyxl import load_workbook  # loads only for a workbook (NFR-13)

    book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    try:
        worksheet = book[_chosen(book, sheet)]
        if (worksheet.max_row or 0) * (worksheet.max_column or 0) > MAX_CELLS:
            raise OperationError("SHEET_TOO_LARGE", limit=MAX_CELLS)
        worksheet.reset_dimensions()
        errors: list[str] = []
        table = build_table(_rows(worksheet, errors), source, worksheet.title)
        formulas, uncached, merged = _scan(data, worksheet._worksheet_path)
    finally:
        book.close()
    others = [name for name in book.sheetnames if name != worksheet.title]
    return table, _warnings(others, formulas, uncached, merged, errors)


def _chosen(book, sheet: str | None) -> str:
    if sheet is None:
        return next(ws.title for ws in book.worksheets if ws.sheet_state == "visible")
    if sheet not in book.sheetnames:
        raise OperationError("SHEET_NOT_FOUND", sheet=sheet, sheets=book.sheetnames)
    return sheet


def _rows(worksheet, errors: list[str]) -> Iterator[tuple[int, list[str]]]:
    cells = 0
    for number, row in enumerate(worksheet.iter_rows(), start=1):
        cells += len(row)
        if cells > MAX_CELLS:
            raise OperationError("SHEET_TOO_LARGE", limit=MAX_CELLS)
        texts = []
        for cell in row:
            if cell.data_type == "e":
                errors.append(cell.coordinate)
                texts.append("")
            else:
                texts.append(cell_text(cell.value))
        yield number, texts


def _scan(data: bytes, path: str) -> tuple[list[str], int, list[str]]:
    """Formula cells, how many have no cached value, and merged ranges, from the sheet XML."""
    formulas, uncached, merged = [], 0, []
    with zipfile.ZipFile(io.BytesIO(data)) as archive, archive.open(path) as part:
        for _, element in iterparse(part, forbid_dtd=True):
            if element.tag == f"{MAIN}c":
                if element.find(f"{MAIN}f") is not None:
                    formulas.append(element.get("r"))
                    uncached += not (element.findtext(f"{MAIN}v") or "")
                element.clear()
            elif element.tag == f"{MAIN}mergeCell":
                merged.append(element.get("ref"))
    return formulas, uncached, merged


def _warnings(others, formulas, uncached, merged, errors) -> list[Issue]:
    found = {
        "SHEETS_IGNORED": others and {"sheets": others},
        "SHEET_FORMULAS": formulas and {"count": len(formulas), "cells": listed(formulas),
                                        "uncached": uncached},
        "SHEET_MERGED": merged and {"count": len(merged), "ranges": listed(merged)},
        "SHEET_CELL_ERRORS": errors and {"count": len(errors), "cells": listed(errors)},
    }  # fmt: skip
    return [
        Issue(code=code, path="file", params=params) for code, params in found.items() if params
    ]
