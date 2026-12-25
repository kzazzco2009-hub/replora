# T11.5 screen-reader smoke test kit

> Since the decision of 2026-12-25 this test is **T19.10**: after the production tests (T19.1 to T19.8), required before go-live (was T11.5).

Goal (`testing.md` T11.5): the wizard and the results work with NVDA on Windows and VoiceOver on iOS, and run state changes are announced politely. A person runs this; no automated test replaces it.

## Setup
- A running Replora with a test account. Use test data only.
- Files: `frontend/e2e/fixtures/orders.csv` and `payments.csv`. On the phone, save both to Files first.
- Windows: NVDA with Chrome or Firefox. Keyboard only, screen off if you can.
- iPhone: VoiceOver with Safari (Settings → Accessibility → VoiceOver).
- Run the whole table once in English (`/en`) and once in Arabic (`/ar`). In Arabic, set the screen reader to an Arabic voice.

## Steps
Mark each row pass, fail or blocked. For a fail, write what was heard.

| # | Do this | Expected to be heard |
|---|---|---|
| 1 | Open New reconciliation from Home | Page title or heading; the "New run steps" list with Upload as the current step |
| 2 | Choose the two files | Each file name, then that it is ready and detected as CSV, without moving focus |
| 3 | Next: Choose the task | The new step, and Choose the task as current |
| 4 | Pick "Match orders with payments", then check the files filled in for Orders and Payments | The template as a checked radio; each picker's label and chosen file |
| 5 | Create draft | That the draft was created, and a reachable Review button |
| 6 | Review | The "Review the plan" heading; every pipeline step is readable in order |
| 7 | Approve and run, then confirm | The dialog title; focus stays inside it; then the run's page opens |
| 8 | Wait on the run's page | State changes (for example Queued, Running, Succeeded) announced once each, without cutting off other speech |
| 9 | View results | "Run results" heading; each summary status with its count |
| 10 | Use the status filter and the search | The chosen filter; the new row count announced |
| 11 | Read the output table | Column headers announced with the cells |
| 12 | Inspect a row, then close | The "Row lineage" sheet title; focus returns to the row's button |
| 13 | Download the report | A button that names the file |

Also check on every page: all controls have a name, nothing is read in the wrong language, and ids or numbers read in a sensible order in Arabic.

With these small files a run can finish before the page opens, so row 8 has nothing to announce. Use larger files for that row, or mark it blocked.

Known on `main` on 2026-12-08; note them if they block a row:
- Focus drops when the wizard changes step (F-08, fix open in #332).

## Record
One block per run. T11.5 needs both screen readers; both languages are expected.

```
Date:              Build (commit):
Screen reader and version:        Browser and device:
Language: en / ar
Rows passed:       Rows failed:
Row # — what was heard — severity (high / medium / low)
```
