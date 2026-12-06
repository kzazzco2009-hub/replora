# P17.2 load test (local), 2026-12-05

`main` `95d267c` plus the scripts in `backend/scripts/load/`. Staging (Vercel + Supabase, real cold starts and pooler) repeats this at P18.8.

## Setup
- **Database:** Postgres 17 in Docker.
- **Server:** the backend in a Linux container (`ghcr.io/astral-sh/uv:python3.14-bookworm-slim`), `uvicorn --workers 4`, on the same Docker network, with `JWT_SECRET` set.
- **Load:** Locust 2.48.0 on the Windows host.
- **Data:** `setup_users.py` made 50 users, each with one finished reconcile run.
- **Commands:**
  - Load test: `uv run locust -f scripts/load/locustfile.py --host http://127.0.0.1:8011 --headless -u 50 -r 10 -t 3m --csv ../docs/reports/p17-2`
  - Pipelines: `uv run python scripts/load/pipeline_timing.py <db> <data_dir> 10000|100000`

## Results
| NFR | Target | Result | |
|---|---|---|---|
| NFR‑1 | GET p95 < 300 ms at 50 users | p95 per GET **110–160 ms**, overall 140 ms; p99 270–540 ms | ✅ |
| NFR‑7 | errors < 0.5 %, no leaks | **0 failures in 8,775 requests** (48.9 req/s); 567 probes for another user's run, all **404** | ✅ |
| NFR‑2 | 10k rows a side < 30 s | **3.3 s** for the whole run (parse, parse, compare, report); peak 183 MiB | ✅ |
| NFR‑3 | 100k-row CSV within 2 GiB, node < 120 s | the CSV parse node was done at **1.3 s**, the whole run at 8.4 s; process peak **401 MiB** | ✅ |

Login takes 880 ms median and 1.3 s p95. That's argon2id (S‑20) at 50 users at once; NFR‑1 covers only GETs. Per-endpoint numbers are in `p17-2_stats.csv`.

## Findings
1. **Three Postgres connections per authenticated request.** `GET run` opens one connection for the caller (`session.caller`), one for the access check (`auth/access.py`) and one for the handler. With `NullPool` (on purpose, for the Supabase pooler) each is a new TCP connection, plus TLS on Supabase. Locally that costs little. Through the pooler it can add tens of milliseconds per request. **For P18.8:** measure it on staging, and if NFR‑1 is at risk, share one connection per request.
2. **A first run on Windows hit TCP port exhaustion** ("Address already in use", 10048): 59 × 500 out of 8,666. The 3 connections × 48 req/s filled Windows' ephemeral port range while closed ports waited in TIME_WAIT. Running the server on Linux fixed it. This is a test-setup artifact, but it is the same fact as finding 1.
3. **Without `JWT_SECRET` each worker process signs with its own random key** (development only), so 31 % of that first run got 401 whenever a request reached a different worker. Production refuses to start without `JWT_SECRET` (S‑02), so this only affects how local tests are set up. Always set it for multi-worker runs.
4. **`run_nodes.started_at` is never written:** a node row is created only when the node finishes. The API's `RunNode.started_at` is therefore always `null`. Follow-up: write the row when a node starts.
