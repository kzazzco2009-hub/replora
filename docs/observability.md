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
Thresholds approved by Developer A (2026-12-10); retuned only if the P18.8 load test on staging shows they are too noisy or too quiet.

| Alert | Query over the last 15 minutes | Fires when |
|---|---|---|
| 5xx rate | `app.access` lines | `status >= 500` is over 2% of requests, with at least 10 of them |
| Failed-run rate | `run finished` lines | `state = FAILED` is over 20% of them, with at least 5 of them |
| Uptime | `GET /api/v1/health` every 5 minutes, from outside | 2 failures in a row (NFR‑9) |

**Cost alerts (NFR‑12)** are set in each provider's dashboard, not in code: Vercel spend
management, Supabase usage alerts, and the OpenRouter credit limit with its email.

**On Vercel Hobby (decision 2026-12-15), only the uptime alert runs.** It is a scheduled GitHub Actions workflow (free on this public repo): two failures in a row open an issue, and the next success closes it. Hobby has no alerting, no log drains and about an hour of runtime logs, so the 5xx and failed-run alerts wait for Pro at commercial launch, where they run on Vercel's own monitoring with the thresholds above (decided by Developer A, 2026-12-10). Until then someone checks the daily housekeeping log line and the failed runs once a day. T19.7 drills the uptime alert.
