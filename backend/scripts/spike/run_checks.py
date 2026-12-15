"""P8.8 D3–D5 on a Vercel preview: pooler, a 6-node run chained step by step, a 50 MiB upload.

uv run python scripts/spike/run_checks.py https://<preview>.vercel.app [--chain-only] [--rows N]

`--rows N` (P18.8, NFR-2) sends N orders and N payments, one in seven with a different amount.
"""

import copy
import json
import sys
import time
import uuid

from common import Client, etag, secret, signed_in, upload

ORDERS = b"order_id,amount\nO-101,100\nO-102,200\nO-103,300\n"
PAYMENTS = b'[{"order_id":"O-101","amount":100},{"order_id":"O-102","amount":190}]'
MIB_50 = 50 * 1024 * 1024
ENDED = {"SUCCEEDED", "FAILED", "PARTIAL", "CANCELLED", "NEEDS_REVIEW"}


def six_nodes(definition: dict) -> dict:
    """The reconcile plan plus `summary_json` and `bundle_zip` (the `results.zip` chain)."""
    six = copy.deepcopy(definition)
    six["nodes"] += [
        {"id": "summary", "operation": {"id": "summary_json", "version": 1}, "params": {}},
        {"id": "bundle", "operation": {"id": "bundle_zip", "version": 1}, "params": {}},
    ]
    six["edges"] += [
        {"source": {"node_id": "compare", "port": "report"},
         "target": {"node_id": "summary", "port": "report"}},
        {"source": {"node_id": "report", "port": "file"},
         "target": {"node_id": "bundle", "port": "report"}},
        {"source": {"node_id": "summary", "port": "file"},
         "target": {"node_id": "bundle", "port": "summary"}},
    ]  # fmt: skip
    six["outputs"] = [{"name": "results", "artifact_type": "OutputFile",
                       "source": {"node_id": "bundle", "port": "file"}}]  # fmt: skip
    return six


def inputs(rows: int) -> tuple[bytes, bytes]:
    """`rows` orders as CSV and the matching payments as JSON."""
    orders = "order_id,amount\n" + "".join(f"O-{i},{i}\n" for i in range(rows))
    payments = [{"order_id": f"O-{i}", "amount": i + (i % 7 == 0)} for i in range(rows)]
    return orders.encode(), json.dumps(payments).encode()


def six_node_run(client: Client, worker_secret: str, orders: bytes, payments: bytes) -> None:
    ws = f"/api/v1/workspaces/{client.ws}"
    ids = [upload(client, "orders.csv", orders)["id"],
           upload(client, "payments.json", payments)["id"]]  # fmt: skip
    body = {"file_ids": ids, "planner": "template", "template_id": "reconcile"}
    status, draft, _ = client.call("POST", f"{ws}/drafts", body)
    assert status == 201, draft
    path = f"{ws}/drafts/{draft['id']}"
    edit = {"definition": six_nodes(draft["definition"])}
    status, patched, _ = client.call("PATCH", path, edit, {"If-Match": etag(client, path)})
    assert status == 200 and patched["validation"]["valid"], patched
    status, run, _ = client.call("POST", f"{ws}/runs", {"draft_id": draft["id"]},
                                 {"Idempotency-Key": str(uuid.uuid4())})  # fmt: skip
    assert status == 201, run
    status, answer, _ = client.call("POST", f"{ws}/runs/{run['id']}/approve",
                                    {"plan_hash": run["plan_hash"]},
                                    {"Idempotency-Key": str(uuid.uuid4())})  # fmt: skip
    assert status == 202, answer
    started = time.perf_counter()
    kick = client.call("POST", "/api/internal/worker/step",
                       headers={"X-Worker-Secret": worker_secret})  # fmt: skip
    assert kick[0] == 200, f"kick {kick[0]}: WORKER_SECRET differs from the deployment's"
    state = run
    while time.perf_counter() - started < 300 and state["state"] not in ENDED:
        time.sleep(2)
        state = client.call("GET", f"{ws}/runs/{run['id']}")[1]
    took = time.perf_counter() - started
    print(f"RESULT chain: run {state['state']} with {len(state['nodes'])} nodes in {took:.1f}s "
          "(one kick; each step started the next)")  # fmt: skip


def fifty_mib_csv() -> bytes:
    """A valid CSV of exactly 50 MiB: 1 KiB rows, the last one padded to fit."""
    header = b"order_id,note\n"
    rows, last = divmod(MIB_50 - len(header), 1024)
    body = b"".join(b"O-%08d,%s\n" % (i, b"x" * 1012) for i in range(rows - 1))
    return header + body + b"O-%08d,%s\n" % (rows, b"x" * (1012 + last))


def big_upload(client: Client) -> None:
    data = fifty_mib_csv()
    assert len(data) == MIB_50
    file = upload(client, "big.csv", data)
    print(f"RESULT upload: {len(data)} bytes, PUT {file['put_status']} straight to Supabase in "
          f"{file['put_seconds']:.1f}s; complete -> {file['status']} "
          f"{file.get('rejection_code') or ''}")  # fmt: skip


def main() -> None:
    client = signed_in(sys.argv[1])
    worker_secret = secret("P88_WORKER_SECRET")
    files = (ORDERS, PAYMENTS)
    if "--rows" in sys.argv:
        files = inputs(int(sys.argv[sys.argv.index("--rows") + 1]))
    six_node_run(client, worker_secret, *files)
    if "--chain-only" not in sys.argv:
        big_upload(client)


if __name__ == "__main__":
    main()
