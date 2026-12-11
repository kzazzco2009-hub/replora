# P11.2 self-review — 2026-12-10

Follows `p11-findings.md` (rounds 1 and 2). Checklist: `docs/design.md` §10.

## What was looked at
- `main` `02c17d3`, `pnpm e2e:shots`: 25 screens × 12 shots, 26 passed.
- All 25 contact sheets, by eye. This includes the screens rounds 1 and 2 only machine-checked.
- At full size, because the sheets are too small to judge detail: run review, progress, results, home and settings (a few combinations each).
- This is Claude's review, not a person's. Nobody has used the app for it (T11.7 is still open).

## Earlier findings
| Id | Now |
|---|---|
| F-11b raw port ids, F-11c identical cards (run review) | fixed |
| F-13c three stacked settings links | fixed |
| N-02 file names break mid-word at 390 px | fixed on Files; the same fault is on Members (C-04) |
| F-13b native selects in settings, F-14b step 2 title "Describe", N-03 narrow search box | still open, low |

## Findings
High: none. Medium: 5. Low: 11 (3 carried over).

| Id | Sev | Screen | Finding | Fix idea |
|---|---|---|---|---|
| C-01 | medium | results, ar | A negative cell shows as `5.00-`: cell text is not isolated from the Arabic direction. | wrap cells in `<bdi>`, `dir="ltr"` for numbers |
| C-02 | medium | results | "Row" counts from 0, while `left_row` beside it gives the file's line (2, 3, …). | show the row number from 1 |
| C-03 | medium | run review, phone | "Approve and run" is below every step card and not sticky (design §6 asks for sticky). | sticky action bar above the tab bar |
| C-04 | medium | members, 390 px | The name and email break mid-word ("Dem/o", "…example.co/m"). | keep words whole and let the table scroll |
| C-05 | medium | run progress | Each step shows an internal id (`left`, `right`, `compare`), in English also in Arabic, and misaligned there. Review shows the file name instead. | show the file name, or nothing |
| C-06 | low | wizard, ar | The step number's full stop is right of the digit, so it reads before it. Round 2 chose this (`bdi dir="ltr"`). | check with a native reader; Arabic list numbers put the stop on the left |
| C-07 | low | results | "507 byte"; every other screen writes "B". | use `formatBytes` |
| C-08 | low | run pages | No section is highlighted in the rail. | mark Runs as current |
| C-09 | low | sign in, sign up, forgot password, MFA | Secondary links look like plain muted text. | underline or link colour |
| C-10 | low | settings | A stray rounded line sits above "Delete account". | remove the border |
| C-11 | low | settings sub-pages | No way back to Settings on the page itself. | back link |
| C-12 | low | runs, 390 px | The run's UUID wraps over three lines and outweighs its name. | shorten it |
| C-13 | low | draft created | The draft ID means nothing to the user (§10 step 5: the element to remove). | remove it |
| F-13b | low | settings | Native selects, unlike the rest of the app. | design decision |
| F-14b, N-03 | low | wizard, results | As in round 2. | — |

## Passed
- RTL mirrors the rail, steps, tabs, tables and chips; sticky first columns sit on the right in Arabic.
- Status always has an icon and a word. Light and dark read the same.
- One clear primary action on sign-in, home, upload, describe and draft.
- No decorative motion or gradient.

## Not judged
- Not in the matrix: failed and needs-review runs, dialogs and sheets, empty Files, Runs and Workflows, `error.tsx`, skeletons.
- `invite-accept` redirects to sign-in, so the invitation screen itself is never shot. Verify email and reset password only show the missing-code state.
- 320 px and touch target sizes: the shots start at 390 px.
- Capture artifacts, not findings: the tab bar in the middle of long phone shots, and a few shots taken before the theme switcher or account name appeared (`next dev`).

## Next
P11.3 needs C-01 to C-05 fixed, then a new round of shots.
