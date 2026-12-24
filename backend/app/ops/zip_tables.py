"""`append_zip_tables` (operations v2 Step 1): the tables inside one ZIP, appended (#3).

Members are read in natural path order and detected by their bytes like an upload, never by
their extension. CSV, XLSX, XLS, JSON and XML are tables; any other member is skipped and named
(`ZIP_MEMBERS_SKIPPED`, review). The ZIP passed the upload limits (S-39); the result is capped.
"""

import fnmatch
import io
import re
import zipfile
from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.detect import detect
from app.ops.csv_adapter import parse_csv
from app.ops.json_adapter import parse_json
from app.ops.table import Table, within_cap
from app.ops.xls_adapter import parse_xls
from app.ops.xlsx_adapter import parse_xlsx
from app.ops.xml_adapter import parse_xml

PARSERS = {"csv": parse_csv, "json": parse_json, "xml": parse_xml,
           "xlsx": parse_xlsx, "xls": parse_xls}  # fmt: skip
WORKBOOKS = {"xlsx", "xls"}
SHOWN = 20


def natural(path: str) -> list:
    """`part2` before `part10`."""
    return [int(part) if part.isdigit() else part.casefold() for part in re.split(r"(\d+)", path)]


def append_zip_tables(
    archive: bytes, source: dict[str, Any], params: dict[str, Any]
) -> tuple[Table, list[Issue]]:
    """Parse every table member and append them; columns must match, as in `append_rows`."""
    tables, warnings, skipped = [], [], []
    with zipfile.ZipFile(io.BytesIO(archive)) as handle:
        names = sorted((i.filename for i in handle.infolist() if not i.is_dir()), key=natural)
        for name in names:
            if params.get("pattern") and not fnmatch.fnmatchcase(name, params["pattern"]):
                continue
            content = handle.read(name)
            kind = detect(content)
            if kind not in PARSERS:
                skipped.append(name)
                continue
            extra = {"sheet": params["sheet"]} if kind in WORKBOOKS and params.get("sheet") else {}
            table, found = PARSERS[kind](content, {**source, "member": name}, **extra)
            tables.append(table)
            warnings += [
                w.model_copy(update={"params": {**w.params, "member": name}}) for w in found
            ]
    if not tables:
        raise OperationError("ZIP_NO_TABLES")
    if any(table.columns != tables[0].columns for table in tables[1:]):
        raise OperationError("COLUMNS_DIFFER", columns=[table.columns for table in tables])
    within_cap(sum(len(table.rows) for table in tables), len(tables[0].columns))
    if skipped:
        params = {"count": len(skipped), "names": skipped[:SHOWN]}
        warnings.append(Issue(code="ZIP_MEMBERS_SKIPPED", path="archive", params=params))
    merged = Table(tables[0].columns, [r for t in tables for r in t.rows],
                   [s for t in tables for s in t.lineage])  # fmt: skip
    return merged, warnings
