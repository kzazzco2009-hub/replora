"""S-13 memory evidence for table operations: peak memory of one step on a `MAX_CELLS` table.

Usage: `uv run python scripts/memory/ops_peak.py build <file>` writes the input (10 columns of
distinct cells, `MAX_CELLS` cells, with lineage; `build <file> 9` leaves room for the column
`lookup_columns` adds), then, in a new process,
`uv run python scripts/memory/ops_peak.py <op> <file>` runs the handler on it and prints the peak
resident memory above the start, the time and the output rows.
"""

import json
import sys
import time
from pathlib import Path

import psutil

from app.core.engine.store import Data
from app.ops.registry import HANDLERS
from app.ops.table import MAX_CELLS, Table

COLUMNS = 10
PARAMS = {"sort_rows": {"by": ["c0", "c1"], "numbers": ["c1"], "descending": ["c0"]},
          "dedupe_rows": {"columns": ["c0", "c1"]}, "dedupe_rows_all": {},
          "filter_rows": {"column": "c1", "test": "greater", "value": "500", "as": "number"},
          "clean_text": {"columns": [f"c{i}" for i in range(COLUMNS)]},
          "group_rows": {"by": ["c0"], "sum": ["c1"], "average": ["c1"]},
          "group_rows_all": {"by": ["c0", "c1"], "sum": ["c1"]},
          "pivot_table": {"rows": "c0", "columns": "c2", "value": "c1"},
          "lookup_columns": {"key": "c0", "columns": ["city"]}}  # fmt: skip


def build(path: Path, columns: int) -> None:
    rows = MAX_CELLS // COLUMNS
    cells = [[f"name {r % 7919} {c}" if c != 1 else str(r % 1000) for c in range(columns)]
             for r in range(rows)]  # fmt: skip
    lineage = [{"file": "big.csv", "file_id": "0" * 32, "row": r + 2} for r in range(rows)]
    table = Table([f"c{c}" for c in range(columns)], cells, lineage)
    path.write_bytes(table.to_data().content)


def small_lookup() -> Data:
    rows = [[f"name {n} 0", f"city {n}"] for n in range(7919)]
    lineage = [{"file": "b.csv", "file_id": "1" * 32, "row": n + 2} for n in range(7919)]
    return Table(["c0", "city"], rows, lineage).to_data()


def measure(op: str, path: Path) -> None:
    content = path.read_bytes()
    inputs = {"table": Data(content, "json")}
    if op == "lookup_columns":
        inputs["lookup"] = small_lookup()
    process = psutil.Process()
    before = process.memory_info().rss
    started = time.perf_counter()
    result = HANDLERS[op.removesuffix("_all"), 1](inputs, PARAMS[op])
    seconds = time.perf_counter() - started
    info = process.memory_info()
    high = max(info.rss, getattr(info, "peak_wset", 0))
    rows = len(json.loads(result.outputs["table"].content)["rows"])
    print(
        f"{op}: input {len(content) / 2**20:.0f} MiB, {MAX_CELLS} cells; "
        f"peak +{(high - before) / 2**20:.0f} MiB; {seconds:.1f} s; {rows} rows out"
    )


if __name__ == "__main__":
    command, file, *more = sys.argv[1:]
    if command == "build":
        build(Path(file), int(more[0]) if more else COLUMNS)
    else:
        measure(command, Path(file))
