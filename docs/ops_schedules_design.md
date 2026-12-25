# Scheduled runs (operations v2, O2.5)

**Why.** Scenario 26 of the owner's proposal: "every Monday, on the new files". Someone who does the
same job each week should only have to upload the file.

**Decided by Developer A (2026-12-25).**
1. **Files:** the newest uploaded file whose name matches a pattern, for example `orders*.csv`,
   uploaded since the last run. No file: the day is skipped and an email says so.
2. **Approval:** saving the schedule approves that exact plan (`plan_hash`) for its runs. If the
   columns or the plan change, the run stops and waits for a person.

**Approaches considered.** Files from Google Drive, SFTP or an inbox: new accounts and stored
secrets, so not now. Approving every run by hand: safest, but then the schedule only saves a click.

## Behaviour
- One schedule per saved workflow: week days, and one name pattern per input (`*` and `?`, letter
  case ignored).
- **When:** once on each chosen day, from 03:00 UTC, because production runs on Vercel Hobby, whose
  cron runs once a day. There is no time to pick. The page shows the next run in the reader's own
  time zone. A missed day is caught up once, never several times.
- **Files:** ready files newer than the ones the last run used (at first: newer than the schedule).
  The newest match wins, and one file never feeds two inputs. If any input has no match, nothing
  runs and the files that did arrive are still new next time.
- **What happens** is kept in `last_outcome`:

| Outcome | Run | Email to the approver |
|---|---|---|
| `started` | approved and queued | no |
| `needs_review` (columns missing) | waits in `NEEDS_REVIEW` | yes, link to the run |
| `needs_approval` (a newer version of the workflow) | the new version waits in `AWAITING_APPROVAL` | yes, link to the run |
| `no_file` | none | yes, link to the workflow |
| `unreadable_file` | none | yes, link to the workflow |
| `stopped` (the approver left the workspace, may no longer approve, or closed the account) | none, and no more | no |

- A run that starts and later fails or asks a question sends no email; the workflow page links to
  the last run.

## Security
- Only a role with `runs.approve` can save or delete a schedule, and only with the `plan_hash` of
  the latest version (409 `PLAN_HASH_MISMATCH` otherwise). The permission is checked again at each
  run, so removing a person stops their schedules.
- The scheduled run goes through the same `start_replay` and `approve` as a manual one. Its audit
  rows (`run.created`, `run.approved`) name the approver, with `detail: schedule`.
- The run's key is the schedule and its due time, unique in the workspace, so two sweeps at once
  can't start it twice.
- Patterns are matched in Python as text, never used as a path or in SQL. Emails carry a link only,
  no file names or data.
- Deleting the workflow deletes its schedule. The table has RLS and the `backend` policy.

## API (additive, `contract-change`)
`PUT /workspaces/{ws}/workflows/{id}/schedule` `{plan_hash, days: [1..7], patterns: [..]}` → `Schedule`;
`DELETE` the same path → 204; `WorkflowDetail.schedule` is the schedule or null.
Days are ISO week days (1 is Monday), in UTC.
