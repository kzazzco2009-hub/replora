"""P17.2 NFR‑2 and NFR‑3: one large reconcile through the API and the worker, timed.

Usage: `uv run python scripts/load/pipeline_timing.py <database_url> <data_dir> <rows>`.
NFR‑2 uses 10000 rows a side (target < 30 s), NFR‑3 100000 (parse node < 120 s, < 2 GiB).
Prints the worker's wall time, when each node finished, and the process's peak memory.
"""

import json
import sys
import time
from datetime import UTC, datetime
from uuid import uuid4

import psutil
from setup_users import account, app_on, finish, reconcile


def files(rows: int) -> list[tuple[str, bytes]]:
    orders = "order_id,amount,note\n" + "".join(f"O-{i},{i},سطر {i}\n" for i in range(rows))
    payments = json.dumps([{"order_id": f"O-{i}", "amount": i + (i % 9 == 0)}
                           for i in range(rows // 10, rows + rows // 10)])  # fmt: skip
    return [("orders.csv", orders.encode()), ("payments.json", payments.encode())]


def main(database_url: str, data_dir: str, rows: str) -> None:
    app = app_on(database_url, data_dir)
    client = account(app, f"10.66.0.{uuid4().int % 250 + 1}", f"t-{uuid4().hex[:8]}@example.com")
    run = reconcile(client, files(int(rows)))
    started, began = time.perf_counter(), datetime.now(UTC)
    finish(app)
    wall = time.perf_counter() - started
    done = client.get(f"{client.base}/runs/{run}").json()
    print(f"rows={rows} state={done['state']} summary={done['summary']} worker_wall={wall:.1f}s")
    for node in sorted(done["nodes"], key=lambda n: n["finished_at"]):
        at = (datetime.fromisoformat(node["finished_at"]) - began).total_seconds()
        print(f"  {node['operation_id']:<14} done at {at:6.2f}s")
    memory = psutil.Process().memory_info()
    print(f"peak memory {(getattr(memory, 'peak_wset', 0) or memory.rss) / 2**20:.0f} MiB")


if __name__ == "__main__":
    main(*sys.argv[1:])
