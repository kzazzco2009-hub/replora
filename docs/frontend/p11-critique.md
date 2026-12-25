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

# P11.3 round — 2026-12-25

`main` `ca660004`, production build, `pnpm e2e:shots`: 25 screens × 12 shots, 26 passed. All 25 contact sheets by eye (Claude's review, not a person's), then the changed screens shot and looked at again.

**Earlier findings:** C-01 to C-05, C-07, C-08, C-10, C-11 and C-13 are fixed and still right in the shots.

| Id | Sev | Screen | Finding | Now |
|---|---|---|---|---|
| D-01 | medium | describe, members, ar | The app's own dropdown is not mirrored: text on the left, arrow on the right. Radix assumes `ltr` unless told, and no screen told it. | fixed: `Select` takes the direction from the locale |
| D-02 | medium | run progress | After a run, "View results" looks the same as "New run", so the next step is not obvious. | fixed: it is the primary button, and so is "Review the plan" when a run waits |
| C-12 | low | runs | The run's full id wraps over three lines. | fixed: its last 8 characters (ids start with a timestamp, so close runs begin alike) |
| D-03 | low | workflows, settings, phone | The tab bar marks nothing: both live under "More". | fixed: "More" is marked, for the eye and for a screen reader |
| D-04 | low | home, 390 px | The status chip touches the date above it when it wraps. | fixed: a gap between them |
| C-09 | low | sign in, sign up, forgot password, MFA | Secondary links look like plain text. | fixed: underlined |
| N-03 | low | results, 390 px | The search box is narrower than the column. | fixed: full width on a phone |

## The states outside the matrix (2026-12-25)
Dialogs, sheets, a failed run, loading, offline, a crashed page, empty lists and the invitation: 15 states × 4 (phone and laptop, both themes, both languages), now part of `pnpm e2e:shots` (`states.shots.ts`). Looked at one by one (Claude's review, not a person's).

| Id | Sev | State | Finding | Now |
|---|---|---|---|---|
| D-05 | **high** | delete file, row lineage, step details, approve | Sticky table cells and the sticky approve bar are painted over the open dialog or sheet: on a laptop they hide the title and the file name of "Delete this file?". They have a `z-index`; the dialogs had none. | fixed: the app shell is its own stacking context (`isolate`); `e2e/overlays.spec.ts` |
| D-06 | medium | row lineage | The source rows name their file by its internal id. | fixed: the file's name; the id only when the file is gone |
| D-07 | low | delete workflow | "Delete" is the ordinary primary button, and first; the other delete dialogs have it red and last. | fixed: the same as the others |
| D-08 | low | crashed page | The text points to "the reference below" when there is none. | fixed: a second text without it (new copy, EN and AR) |
| D-09 | low | failed run | "New run", the only next step, is a plain link. | fixed: the primary button when there are no results |

**High: none left. Medium: none left. Low: none open.** The owner answered the last three on #1 (8065588332):
- **C-06:** the full stop stands to the left of the digit in Arabic. It already did (#434); checked in a picture.
- **F-13b:** the four pickers stay the browser's own.
- **F-14b:** step 2 is now "Choose the task" / «اختر المهمة».

## The walkthrough (P11.5, 2026-12-25)
"Reconcile two files" by Claude, an AI, in place of people: Arabic at 390 px, English and Arabic at 1366 px. It cannot show whether a newcomer finds the way; that is T19.9.

| Id | Sev | Finding | Now |
|---|---|---|---|
| Q1 | **high** | "Missing on the left" never says which file is left. | fixed: "Missing in payments.csv"; "the first file" for a saved workflow, whose run does not name its files |
| Q2 | medium | The results table shows codes and internal column names (`value_diff`, `left_amount`), in Arabic too. | fixed: words on screen; the downloaded file is unchanged |
| Q3 | low | The orders and payments files are picked by hand even when their names say which is which. | fixed: filled in when exactly one name fits, still changeable |
| Q4 | low | Two more clicks between approving and the results. | one less: approving opens the run |

**Still not judged:** a needs-review run (the scan screen of #530 is one, and the owner is looking at it).

**Baselines:** they can only be made on Linux (`e2e/visual/README.md`), and most are older than the current screens.
