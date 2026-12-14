"""S-13 memory evidence for table operations: peak memory of one step on a `MAX_CELLS` table.

Usage: `uv run python scripts/memory/ops_peak.py build <file>` writes the input (10 columns of
distinct cells, `MAX_CELLS` cells, with lineage), then, in a new process,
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
          "clean_text": {"columns": [f"c{i}" for i in range(COLUMNS)]}}  # fmt: skip


def build(path: Path) -> None:
    rows = MAX_CELLS // COLUMNS
    cells = [[f"name {r % 7919} {c}" if c != 1 else str(r % 1000) for c in range(COLUMNS)]
             for r in range(rows)]  # fmt: skip
    lineage = [{"file": "big.csv", "file_id": "0" * 32, "row": r + 2} for r in range(rows)]
    table = Table([f"c{c}" for c in range(COLUMNS)], cells, lineage)
    path.write_bytes(table.to_data().content)


def measure(op: str, path: Path) -> None:
    content = path.read_bytes()
    process = psutil.Process()
    before = process.memory_info().rss
    started = time.perf_counter()
    result = HANDLERS[op.removesuffix("_all"), 1]({"table": Data(content, "json")}, PARAMS[op])
    seconds = time.perf_counter() - started
    info = process.memory_info()
    high = max(info.rss, getattr(info, "peak_wset", 0))
    rows = len(json.loads(result.outputs["table"].content)["rows"])
    print(
        f"{op}: input {len(content) / 2**20:.0f} MiB, {MAX_CELLS} cells; "
        f"peak +{(high - before) / 2**20:.0f} MiB; {seconds:.1f} s; {rows} rows out"
    )


if __name__ == "__main__":
    build(Path(sys.argv[2])) if sys.argv[1] == "build" else measure(sys.argv[1], Path(sys.argv[2]))
