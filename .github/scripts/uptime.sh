#!/usr/bin/env bash
# P19.5 uptime check (NFR-9, decision 2026-12-15): GET the health URL; on a failure, check
# again a minute later. Two failures in a row open one `uptime` issue; the next success closes it.
# Needs: $1 the URL, GH_TOKEN, GH_REPO. Optional: UPTIME_RETRY_SECONDS (default 60).
set -euo pipefail

url="$1"
check() { curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$url" || echo 000; }
open_issue() { gh issue list --label uptime --state open --json number --jq '.[0].number // empty'; }

status=$(check)
if [ "$status" != 200 ]; then
  sleep "${UPTIME_RETRY_SECONDS:-60}"
  status=$(check)
fi
issue=$(open_issue)
echo "health $url -> $status (open issue: ${issue:-none})"

if [ "$status" = 200 ]; then
  [ -n "$issue" ] && gh issue close "$issue" --comment "Recovered: health answered 200 at $(date -u +%FT%TZ)."
  exit 0
fi
if [ -z "$issue" ]; then
  gh label create uptime --color B60205 --description "Uptime check (P19.5)" 2>/dev/null || true
  gh issue create --label uptime --title "Uptime: health check failing" \
    --body "Health check failed twice in a row (last status $status) at $(date -u +%FT%TZ). Runbook: docs/runbook.md."
fi
exit 1
