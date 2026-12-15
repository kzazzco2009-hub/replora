# P11 findings (first round) — 2026-12-05

Source: `pnpm e2e:shots` on main (24 screens x 12 shots + contact sheets in `frontend/e2e-shots/`, git-ignored) and the new axe, keyboard and reduced-motion specs. Critique checklist: `docs/design.md` section 10; plan steps P11.2 and P11.4.
Counts: **high 7, medium 7, low 4**.
Tracked in the specs' typed `KNOWN_ISSUES` (so a fix turns a test red until the entry is removed): F-01, F-02, F-03, F-06, F-07, F-08.

## How much was actually looked at
- Contact sheets critiqued by eye (12 shots each): sign-in, home, new-run-describe, new-run-draft, run-review, run-progress, run-results, settings, not-found. Tablet layout measured in the browser (F-04).
- Sheets generated but only machine-checked (axe, first Tab, reduced motion): sign-up, verify-email, forgot-password, reset-password, mfa, invite-accept, files, new-run-upload, new-run-files, runs, workflows, settings-security, settings-members, settings-data, settings-delete-account. They need a human look in round 2.
- Not reachable without touching `src`: error.tsx / global-error.tsx, the dev-only tokens-preview page, workflows with data (no save UI on main), needs-review and failed run states, the 320 px width and 44 px target audit (only 390/820/1440 are shot).

## Axe (WCAG 2.1 A/AA, serious and critical only; en+ar, light+dark, 390 and 1440)
| Rule | Where | Notes |
|---|---|---|
| html-has-lang (serious) | not-found, all 8 combos | F-01 |
| color-contrast (serious) | home and runs, light + en, both widths | F-02 |
Zero violations on the other 22 screens x 8 combos (176 cases). Color-contrast did not fire in ar or dark.

## HIGH
- **F-01 not-found: the built-in 404 is unbranded and has no language.** Plain black/white system font, `<html>` has no `lang` or `dir`, pure black in dark theme, ignores the theme and the locale (English text in /ar). Seen: not-found, all 12 shots; axe html-has-lang on all 8 combos. Fix: a localized `not-found.tsx` inside the `[locale]` layout (and `lang`/`dir` on the root fallback) with the app tokens.
- **F-03 not-found: no way out.** No link home, nothing focusable (first Tab leaves the page, no skip link). Design 5: error and empty states give the next action. Fix: add a "Back to home" link in the localized 404.
- **F-02 home and runs: "Awaiting approval" badge text fails AA in light theme.** 12px saffron `rgb(217,154,11)` on white is about 2.4:1 (needs 4.5:1). Seen: home and runs, light + en, 390 and 1440. Fix: use a darker saffron-ink token for text in light theme (the dark theme passes).
- **F-04 shell at 820 px: the nav rail is stacked above the header.** The layout is `flex-col lg:flex-row`, so from 640 to 1023 px the icon rail takes a 316 px tall band above the header; the page content starts at y=316 (measured in the viewport, home, tablet). Every signed-in screen, all themes and locales. Fix: switch to row at the width where the rail appears (md), or make the rail a real top bar.
- **F-05 new-run-draft: raw i18n key shown to the user.** The text `plans.reconcile` is rendered under "Draft created" (en and ar), and the dev console logs `MISSING_MESSAGE: plans.reconcile`. Fix is already in open PR #285.
- **F-06 dialogs lose focus on close.** After Escape on the approve dialog, focus is on `<body>`, in en and ar (proven: `active element = BODY`). Root cause: `src/components/ui/dialog.tsx` renders `RadixDialog.Content` without a `Trigger`, and Radix only returns focus to `triggerRef`. Affects every user of the wrapper (run-review, run-actions, members, delete-account). Fix: restore focus in `onCloseAutoFocus` (remember `document.activeElement` on open).
- **F-07 Select trigger has no visible focus ring.** In the keyboard flow Tab stops on the Orders and Payments pickers show no ring. Measured: `outline-width: 2px` but `outline-style: none` because `outline-none` sets `--tw-outline-style: none`. Fix: add `focus-visible:outline-solid` in `src/components/ui/select.tsx` (the Dialog close button, without `outline-none`, is fine).

## MEDIUM
- **F-08 focus is dropped on every wizard step change.** After Next (upload to describe), Create draft, and Review, the clicked button unmounts and focus goes to `<body>`; the next Tab starts from the top or leaves the page. Fix: move focus to the new step's heading.
- **F-09 hydration mismatch in the dev console.** `Hydration failed because the server rendered HTML didn't match the client` appears on some loads (11 times in one full e2e run, 3 in the matrix run), and the tree is rebuilt; it made the keyboard test flaky (Enter on "Choose files" lost). Not triaged: the harness forces the theme with a cookie and localStorage, so a theme-related mismatch is possible but not proven. Needs a look with a plain browser.
- **F-10 theme and language switchers read as one word.** The header shows "LightDarkSystem" with no spacing, no pressed/selected style, in every shell and auth page (all viewports, both locales); AR / EN also show no current-language state. Fails the "no colour-only/ambiguous signals" and hierarchy checks. Fix: a segmented control with `aria-pressed` and a visible selected state.
- **F-11 run-review in Arabic: values left-aligned under right-aligned labels, and untranslated ids.** In ar, "المدخلات / المخرجات" are right-aligned while `file`, `table`, `left`, `right`, `report` sit at the left edge in English; also two identical "Read a CSV file" cards that do not say which file. Fix: `text-start` on the values, map the port ids to labels, show the file name.
- **F-12 AR dates are garbled.** On home (and runs) the date shows as `05م 7:58 .2026/12/` in Arabic: the parts are in the wrong visual order. Fix: format with `Intl.DateTimeFormat` in the locale and wrap in `<bdi>`.
- **F-13 settings: weak hierarchy and small targets.** The Digits fieldset comes before the Profile fields; Security / Members / Your data are big stacked links between them; language and time zone are native selects while the rest uses the custom Select; the text "UTC" repeats under the time zone select; theme and digits radios look about 16px (below 44px target at 390). Fix: order Profile first, a sub-nav row, consistent controls, 44px targets.
- **F-14 page title does not follow the step.** Step 2 (Describe) and "Draft created" still show the heading "Upload your files"; the AR step line renders as ".1 الرفع — 2.الوصف" (bidi punctuation). Fix: a title per step; wrap the numbers in `<bdi>`.

## LOW
- **F-15 results page is thin against the spec.** Only the summary chips and the output files; design 5 lists filter tabs, a virtualised table and a lineage sheet (golden-flow `results show the preview table (en)` already fails on main). The large empty area below at 1440.
- **F-16 results summary chips** put the count outside the pill (a pill inside a box).
- **F-17 home: Saved workflows shows an error state** ("couldn't be loaded") in a clean environment; the cause was not investigated. Recent runs are two identical rows (same title, same time).
- **F-18 draft id in ar:** the UUID and its label are in the wrong visual order; wrap the id in `<bdi>`.

## Passed
- Reduced motion: no running animation or transition over 10 ms on any of the 24 screens (en, light, 1440, after one Tab).
- First Tab reaches the skip link (or the nav) on 20 of the 21 screens that load without a wizard step; only the 404 fails (F-03). The ring is visible on all of them.
- The whole golden flow (upload, template, pick files, draft, review, approve, results) works with Tab, Enter, Space, Escape and arrows only, in en and ar, apart from F-06, F-07 and F-08.
- AR/EN parity and RTL mirroring look right on the rail, steps and chips (run-progress, run-results); status is never colour only (icon + text).

## Test notes
- Baseline on main: `golden-flow.spec.ts` "results show the preview table (en)" fails (also before this work); `golden flow (en)` failed once at a 5 s expect on a cold `next dev` compile.
- Phone full-page shots show the fixed bottom tab bar in the middle of the page (full-page capture artifact, not an app problem).
- `Target crashed` (Chromium) happened three times when the specs left every browser context open; fixed in the harness (contexts are closed after each test).

---

# Round 2 — 2026-12-06 (prepared, PRs not yet pushed)

Base: `main` 92b6f14. Baseline shots taken on main (25 passed), then on a scratch merge (not pushed) of main + #321 + the three fix branches below. Looked at: home, run-review, run-results, settings, new-run-draft (all touched) + sign-in and files (random). Axe, keyboard and reduced-motion specs on the merge: green (keyboard golden flow 7/8 runs, one flake on the first cold compile; F-09 hydration race, fixed in #320, is the known source).
Unit tests on the merge: 1388 passed; lint, typecheck, format:check, gitleaks clean.

## Status of round 1 findings
| Id | Status |
|---|---|
| F-01, F-03 | fixed, #310 |
| F-02 | fixed, #313 |
| F-04 | fixed, #314 (tablet rail verified beside content in the shots) |
| F-05 | fixed, #285 |
| F-06, F-07 | fixed, #315 (spec entries removed in #321, open) |
| F-09 hydration | fixed in #320 (open, not merged) |
| F-17 home workflows error | gone on main: shows the empty state (#290 and the workflows stack) |
| F-18 draft id | already in `<bdi>` on main |
| F-15 results thin | mostly fixed (#285: preview table, filter tabs); the lineage sheet exists; the empty area under the table at 1440 is cosmetic, low, later |
| F-10, F-12 | fixed in branch A (feat/p11-r2-switchers-dates) |
| F-08, F-14 | fixed in branch B (feat/p11-r2-wizard-focus) |
| F-11 (alignment), F-13 (order, repeated zone), F-16 | fixed in branch C (feat/p11-r2-review-settings-results) |
| N-01 (new) results filter tabs overlap at 390 px | medium, fixed in branch C (tabs no longer shrink, they scroll) |

## What is clean now (checked in the shots)
- Header switchers read as controls, chosen option filled, fit at 390, ltr and rtl, light and dark (home, sign-in, run-review, results, settings, files).
- AR dates read in order ("م 6:13 ،2026/12/06"); cause was `<bdi dir="ltr">`, not Intl.
- Wizard: title follows the step, AR step line "1. الرفع — 2. الوصف" intact; focus lands on the new step title / draft heading / `<main>` after Review.
- run-review AR: port names start at the same edge as the labels.
- Settings: profile first, no repeated "UTC", 44px rows.
- Results at 390: tabs scroll, chips have no box around the pill.
- Sign-in: no findings (language and theme reachable before login; AR/EN mirror correct).

## Still open
| Id | Sev | What | Why not fixed |
|---|---|---|---|
| F-11b | medium | run-review shows raw port ids (`file`, `table`, `left`, `right`, `report`) in AR and EN | needs new AR+EN copy (question Q1) |
| F-11c | medium | two identical "Read a CSV file" cards do not say which file | needs the file name per node (question Q2) |
| F-13b | low | Language and Time zone are native selects, the rest of the app uses the custom Select | design decision (question Q3) |
| F-13c | low | Security / Members / Your data are three big stacked links | layout decision (question Q4) |
| F-14b | low | step 2 title is the step name "Describe"; AR "الوصف" is terse | copy decision (question Q5) |
| N-02 | medium | Files at 390 px: file names break mid-word ("orders.cs / v", "payments / .csv") because the table squeezes the name column | layout decision: scroll with sticky first column vs. cards (question Q6) |
| N-03 | low | Run results at 390: "Search table" input is narrower than the column; Output table header row sticks under the bottom bar only in full-page captures (artifact) | cosmetic, later |
| F-15 | low | results empty area at 1440 | cosmetic, later |
| Not looked at | — | sign-up, verify-email, forgot/reset password, mfa, invite-accept, workflows, runs, new-run-upload/files, settings-security/members/data/delete-account sheets (round 1 list) still need a human look; 320 px and the needs-review/failed states are still unreachable | next round |

N-02: decided B (cards), PR #424.

Counts after round 2 (if A, B, C merge): high 0, medium 3 (F-11b, F-11c, N-02), low 5.
