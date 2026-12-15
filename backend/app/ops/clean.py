"""`clean_text` (operations v2 Step 1): tidy text in the named columns, in place.

`arabic_letters: fold` changes spelling (ة → ه), so it is for matching keys, not for display.
"""

import re
from typing import Any

from app.core.validation import Issue
from app.ops.columns import require
from app.ops.table import Table

SPACES = re.compile(r"[ \t   -   　]+")
INVISIBLE = re.compile(r"[​-‏‪-‮⁠⁦-⁩؜﻿]")
ARABIC_MARKS = re.compile(r"[ً-ٰٟـ]")
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
FOLD = str.maketrans("أإآٱىةؤئ", "اااايهوي")


def cleaner(params: dict[str, Any]):
    """The cell function for these options, applied in a fixed order."""
    steps = []
    if params.get("invisible", True):
        steps.append(lambda text: INVISIBLE.sub("", text))
    if params.get("arabic_marks", False):
        steps.append(lambda text: ARABIC_MARKS.sub("", text))
    if params.get("arabic_letters", "as_is") == "fold":
        steps.append(lambda text: text.translate(FOLD))
    if params.get("digits", "as_is") == "latin":
        steps.append(lambda text: text.translate(DIGITS))
    case = params.get("case", "as_is")
    if case != "as_is":
        steps.append(str.upper if case == "upper" else str.lower)
    if params.get("spaces", True):
        steps.append(lambda text: SPACES.sub(" ", text).strip())

    def clean(text: str) -> str:
        for step in steps:
            text = step(text)
        return text

    return clean


def clean_text(table: Table, params: dict[str, Any]) -> tuple[Table, list[Issue]]:
    """Clean the named columns. A cell that had text and ends up empty goes to review."""
    names = list(dict.fromkeys(params["columns"]))
    require(table, names)
    clean, indexes = cleaner(params), [table.column(name) for name in names]
    rows = [list(row) for row in table.rows]
    emptied = dict.fromkeys(names, 0)
    for row in rows:
        for name, i in zip(names, indexes, strict=True):
            before, row[i] = row[i], clean(row[i])
            emptied[name] += bool(before) and not row[i]
    warnings = [Issue(code="CLEAN_EMPTIED", path="table", params={"column": name, "count": count})
                for name, count in emptied.items() if count]  # fmt: skip
    return Table(table.columns, rows, table.lineage), warnings
