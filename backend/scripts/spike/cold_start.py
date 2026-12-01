"""P8.8 D2 on a Vercel preview: cold-start latency, measured from outside.

    uv run python scripts/spike/cold_start.py https://<preview>.vercel.app [samples] [wait_s]

It calls `/api/internal/boot` every `wait_s` seconds (default 600: long enough for an idle instance
to be stopped) and records the round trip and whether the process was cold. Leave it running.
"""

import statistics
import sys
import time

from common import Client, secret


def p95(values: list[float]) -> float:
    return sorted(values)[max(0, round(0.95 * len(values)) - 1)]


def main() -> None:
    base, samples = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 12
    wait = int(sys.argv[3]) if len(sys.argv) > 3 else 600
    client = Client(base, secret("Vercel protection bypass secret"))
    headers = {"X-Worker-Secret": secret("WORKER_SECRET")}
    cold, warm = [], []
    for index in range(samples):
        status, body, seconds = client.call("GET", "/api/internal/boot", headers=headers)
        assert status == 200, body
        (cold if body["cold"] else warm).append(seconds)
        _, _, again = client.call("GET", "/api/internal/boot", headers=headers)
        warm.append(again)
        print(f"sample {index + 1}/{samples}: {seconds:.2f}s cold={body['cold']}, "
              f"then warm {again:.2f}s")  # fmt: skip
        if index + 1 < samples:
            time.sleep(wait)
    for name, values in (("cold", cold), ("warm", warm)):
        if values:
            print(f"RESULT {name} start: n={len(values)} p50={statistics.median(values):.2f}s "
                  f"p95={p95(values):.2f}s max={max(values):.2f}s")  # fmt: skip


if __name__ == "__main__":
    main()
