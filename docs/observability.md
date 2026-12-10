# Production observability (P19.5)

What the backend writes, and the alerts built on it. Logs are one JSON object per line on
stderr (P0.11), with a request ID; passwords, tokens, cookies, codes and emails are scrubbed
(S‑87). Vercel keeps them in its function logs, which the alerts query.

## Signals the code writes
| Signal | Log line | Fields |
|---|---|---|
| Every request | `logger: app.access`, `message: request` | `method`, `path`, `status`, `duration_ms`, `request_id` (no query, body, headers or IP) |
| An unhandled error (a 500) | `logger: app.api.problem`, level `ERROR`, `message: unhandled error` | `exception`, `request_id` |
| A run stops | `logger: app.worker`, `message: run finished`, level `WARNING` for `FAILED` and `PARTIAL`, else `INFO` | `run_id`, `workspace_id`, `state`, `issues` (codes, such as `RUN_CRASHED`, `RUN_TIMEOUT`, `NODE_FAILED`), `seconds` |
| A chain kick failed | `logger: app.api.internal`, level `WARNING` | the error (the cron re-kicks within a day, D9) |

`run finished` is written once each time a run stops, including at `NEEDS_REVIEW` (it stops for a
review, and the run carries on after a later approval).

## Alerts (T19.7)
Proposed thresholds, to tune after the P18.8 load test on staging.

| Alert | Query over the last 15 minutes | Fires when |
|---|---|---|
| 5xx rate | `app.access` lines | `status >= 500` is over 2% of requests, with at least 10 of them |
| Failed-run rate | `run finished` lines | `state = FAILED` is over 20% of them, with at least 5 of them |
| Uptime | `GET /api/v1/health` every 5 minutes, from outside | 2 failures in a row (NFR‑9) |

**Cost alerts (NFR‑12)** are set in each provider's dashboard, not in code: Vercel spend
management, Supabase usage alerts, and the OpenRouter credit limit with its email.

**To decide (owners):** the tool that runs the queries and the uptime check: Vercel
Observability with a log drain, or an error tracker such as Sentry. Each needs an account, and its
DSN or token goes in Vercel's env vars only. T19.7 drills the alerts on staging: a synthetic 5xx
spike, and a batch of runs failed on purpose.
