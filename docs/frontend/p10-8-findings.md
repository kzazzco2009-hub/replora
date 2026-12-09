# P10.8 findings from the golden-flow e2e (PR 2, branch test/p10-8-golden-flow)
Found 2026-12-05 by running the UI against the real backend (origin/main c7881ff + PR #280 harness). Nothing under frontend/src was changed; the e2e documents F1 with an expected-failure test.

## F1 — FRONTEND BUG: the results page never shows the preview table for a real run
- Where: `frontend/src/lib/api/results.ts` `isTabular()` (lines 44-51) used by `src/components/features/results/run-results.tsx:65` (`query.data.filter(isTabular)`).
- Expected: a finished reconciliation run shows the "Output table" preview (columns, rows with statuses, filter tabs, search, pagination), as in P10.6.
- Actual: the page shows the summary counts (Matched 2, Different 1, Missing left 1, Missing right 1), the "Output files" list with `report.csv` and its Download button, and NO preview section at all.
- Cause (proven): `isTabular` requires `output.row_count != null`. The real API returns `row_count: null` for `report.csv` (type "OutputFile", format "csv"), see `GET .../outputs` in the smoke test: `[{"name":"report.csv","type":"OutputFile","format":"csv","row_count":null}]`. `GET .../outputs/{id}/preview` itself works (200, 4 rows, total 4). The MSW fixture (`tests/msw/handlers/results.ts`, `row_count: 3`, type "ComparisonReport") hides the bug (this is mismatch M2 from the discovery notes, which I wrongly judged harmless then).
- Fix type: FRONTEND (the contract declares `OutputArtifact.row_count` nullable, so no Change Request). Drop the `row_count` condition (keep type + csv/json format), use `total` from the preview for the count, and change the MSW fixture to `row_count: null` / type "OutputFile" so the unit tests cover the real shape.
- Evidence in the PR: `e2e/golden-flow.spec.ts` "results show the preview table (en)" is marked `test.fail(...)` and reports as an expected failure; once F1 is fixed it "unexpectedly passes" and the `test.fail` line must be removed in the fix PR.

## F2 — FRONTEND BUG (missing translations): the draft explanation is shown as a raw key
- Where: `src/components/features/describe/planner-explanation.tsx:32-33` renders `t(explanation.key, explanation.params)`.
- Expected: a sentence in AR/EN for the template plan.
- Actual: the draft view ("Draft created") shows the literal text `plans.reconcile`; the browser console logs `MISSING_MESSAGE: Could not resolve plans.reconcile in messages for locale en` (and `ar`). `messages/en.json` and `ar.json` have no `plans` namespace.
- Cause: the backend (`backend/app/core/planner/template.py:135,152`) sends `key: "plans.reconcile"` with params `{key, value, left, right}` (column names and the two file labels) and `key: "plans.merge"` with `{files}`; the frontend never got those messages (the MSW draft fixture uses another key, so unit tests don't see it).
- Fix type: FRONTEND: add `plans.reconcile` and `plans.merge` to both message files (the parity test then keeps AR/EN in sync) and a unit test with the real keys/params. Optionally ask Developer A to list the complete set of explanation keys in api_contract §6 (docs only, no contract change).
- Not covered by the e2e (the spec does not assert the explanation text, so it would not break when fixed).

## F3 — FRONTEND (minor): React warning in the describe step
- Console (dev): "Select is changing from uncontrolled to controlled" (Radix Select in `describe-step.tsx:243-262`, `value={assignments[index]}` is `undefined` until the first pick). 12 occurrences over 3 flows. No visible effect. Fix: pass `value={assignments[index] ?? ""}` or keep it uncontrolled; low priority.

## Observations (no action needed)
- The radio inputs of the template picker are `sr-only` and sit under their labels, so `locator.check()` times out; the spec clicks the label text and then asserts the radio is checked (what a user does). Not a user-facing problem.
- The whole flow (EN and AR, rtl) works against the real backend: upload of 2 CSVs through the signed PUT, template + file selects, draft, review, approve (confirm dialog), run to SUCCEEDED (about 1-2 s), results summary 2/1/1/1, download of report.csv (non-empty).

## STATUS (PR 3, branch fix/p10-8-results-preview-and-copy, not yet committed)
F1, F2, F3 fixed in frontend only (see the PR body). Notes: preview rule is now CSV only (the preview endpoint returns 422 for other formats, so the old "csv or json" rule was also wrong for JSON); the reconcile sentence uses only {left} and {right} because the backend omits {key}/{value} when it cannot detect them (next-intl would throw on a missing argument).

## F4 — FRONTEND (minor, found by PR 3 members e2e, 2026-12-06): hydration mismatch on /settings/members (dev)
- Console (`next dev`, WebServer log): "Hydration failed because the server rendered HTML didn't match the client" in `MembersPage` (`src/app/[locale]/(app)/settings/members/page.tsx:604`). Server HTML is the loading skeleton (`role=status`, `aria-label="Loading members"`, from `if (me.isPending) return <MembersLoading />`), the client's first render is already the `<h1>` page, so `useMe()` is not pending on the client's first render. React recovers by re-rendering on the client; the specs pass and nothing is visible to the user.
- Seen 1-2 times per full `pnpm test:e2e` run, only in the members spec (EN and/or AR); not in the mfa spec. Which navigation triggers it (owner `page.reload()` or the first `goto`) is not pinned down.
- Not a contract mismatch. No workaround in the e2e. Fix is frontend-side (small PR): make the first client render match the server's (e.g. do not read a cached `me` during hydration), after finding which navigation triggers it.
