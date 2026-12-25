# Operations v2, Step 1 design: everyday table operations (Change Request draft)

Status: **proposed** (Developer A, 2026-12-14), for the frontend's review. This is the design that the Step 1 Change Request (`api_contract.md` §9) will put into `contracts/`. Nothing in `contracts/` changes in this PR. Once both owners agree, the CR PR (contract + EN/AR copy) comes first, then test-first code PRs, one or two operations each.

Sources: the owners' plan on #1 (7676047836, accepted in 7690978322): Step 1 as one CR, then code; it may land before go-live if the CR is agreed before P19.6. The request set v0 (#1 7690990997: 30 written scenarios, a stand-in until real requests arrive). `api_contract.md` §5 (the `params_schema` subset), §9 (CR). `plan.md` §1: no model-generated code is ever executed. Everything here is a typed operation with a pure function.

## What exists today
- 23 operations (`backend/app/ops/registry.py`). Table-to-table: `normalize` (key trim and case, number and date columns), `map_columns` (rename), `append_rows` (2–10 tables, same columns), `compare`.
- A table is text cells plus one lineage entry per row (`{file, file_id, member, row, page, ops}`). Cells stay text until an operation reads them as numbers (`numbers.read_decimal`: Arabic-Indic and Persian digits, both separator styles) or dates (`dates.read_dates`: ISO, or DMY/MDY read from the column, ambiguity goes to review).
- A missing column fails `compare` with `COLUMN_MISSING`; `normalize` turns it into `SCHEMA_DRIFT` (review). The per-table memory cap is `MAX_CELLS` = 1,000,000 (`TABLE_TOO_LARGE`, S‑13).
- A run takes at most 10 files (`MAX_FILES_PER_RUN`, `max_files ≤ 10` in the frozen workflow schema). A ZIP holds at most 25 members (`ZipLimits`), and `extract_member` takes one member by path.
- `RunNode` has a state and warnings, but **no row counts**, so a step that drops rows would not show how many.

## Request set coverage
Step 1 makes 8 of the 30 scenarios doable (#8–#14, #23), plus #3 (12 monthly files) with `append_zip_tables`. #23 already works for **number** columns today (`normalize.numbers`); Step 1 adds it for text columns (IDs, phone numbers). Coverage goes from 6 of 30 to 15 of 30 (50 %).

## Decisions
1. **Eight new operations**, all version 1, all in the existing `params_schema` subset (strings, integers, booleans, enums, arrays of strings; `x-replora-widget: column` on column params). No `oneOf`, no expressions, no free-form code.

| Operation | Ports | Scenarios |
|---|---|---|
| `filter_rows` | `table` → `table` | #8, #21 (with Step 2b) |
| `select_columns` | `table` → `table` | #11 |
| `sort_rows` | `table` → `table` | #10 |
| `dedupe_rows` | `table` → `table` | #9 |
| `clean_text` | `table` → `table` | #12, #23 |
| `split_column` | `table` → `table` | #13 |
| `merge_columns` | `table` → `table` | #14 |
| `append_zip_tables` | `archive` (RawFile, a ZIP) → `table` | #3 |

2. **`filter_rows`: one condition per step.** Params: `column` (column, required), `test` (required, enum below), `value` (string), `values` (array, for `one_of`), `upper` (string, for `between`), `as` (`text` default, `number`, `date`).
   - Tests: `equals`, `not_equals`, `contains`, `not_contains`, `starts_with`, `ends_with`, `one_of`, `empty`, `not_empty`, `greater`, `greater_or_equal`, `less`, `less_or_equal`, `between` (inclusive).
   - Text tests compare after trimming, Unicode NFC and `casefold`. For Arabic spelling variants, `clean_text` runs first (the planner is told so).
   - `as: number` reads cells and the value with `numbers.read_decimal` (same rules as `normalize`). `as: date` takes ISO `YYYY-MM-DD` cells and value, which is what `normalize.dates` outputs. The planner puts `normalize` first when dates aren't ISO.
   - **AND is two steps in a row; OR is `one_of`.** That keeps the form simple and inside the schema subset. A request with OR across columns waits for Step 2b's expression language.
   - **No silent loss:** a cell that can't be read as the asked type never matches. The step warns `FILTER_UNREADABLE` (`column`, `count`, `rows`: the first 20 row numbers), so the run stops at review. A value that can't be read (a non-number for `as: number`) fails the step as `FILTER_VALUE_INVALID` before any row is read. A missing column fails as `COLUMN_MISSING`, as in `compare`.
   - Rows that pass keep their lineage; the step adds `filter_rows@1`.
3. **`select_columns`.** Params: `columns` (columns, required, at least 1), `mode` (`keep` default, `drop`). `keep` also orders the columns as listed. Dropping every column fails as `COLUMNS_NONE_LEFT`. A missing column fails as `COLUMN_MISSING`.
4. **`sort_rows`: several keys, stable.** Params: `by` (columns, required, in priority order), `descending` (columns, a subset of `by`), `numbers` and `dates` (columns read as numbers or ISO dates, the same names as in `normalize`). Every other key sorts as text: NFC, `casefold`, then code point order. Locale collation (ICU) is not in v1; for Arabic, code point order follows the alphabet except the hamza forms, which `clean_text` can fold. Empty and unreadable cells sort last in both directions; unreadable cells also warn `SORT_UNREADABLE` (`column`, `count`).
5. **`dedupe_rows`.** Params: `columns` (columns; empty means the whole row), `keep` (`first` default, `last`), `match` (`exact`, or `loose` by default: trim, NFC, `casefold`). It keeps one row per key, in the original order. The kept row's lineage gains `duplicates: n`, the number of rows removed for it, so the count shows wherever lineage is shown. Arabic spelling variants: `clean_text` first.
6. **`clean_text`: in place, on the columns named.** Params: `columns` (required), `spaces` (bool, default true: trim, and collapse runs of spaces, tabs and no-break spaces), `invisible` (bool, default true: remove zero-width and bidi control characters), `case` (`as_is` default, `upper`, `lower`), `digits` (`as_is` default, `latin`: Arabic-Indic and Persian digits to 0–9), `arabic_marks` (bool: remove harakat and tatweel), `arabic_letters` (`as_is` default, `fold`: أ إ آ ٱ → ا, ى → ي, ة → ه, ؤ → و, ئ → ي).
   - `fold` is **for matching, not for display**: it changes spelling (ة → ه). The param's help text says so, and the planner only uses it on key columns before `compare` or `dedupe_rows`.
   - It never removes a row. It reports nothing unless a cell becomes empty that wasn't: then `CLEAN_EMPTIED` (`column`, `count`) goes to review.
7. **`split_column`.** Params: `column` (required), `separator` (string, required, 1–10 characters; a space splits on any run of spaces), `into` (array of 2–10 new names, required), `from` (`start` default, `end`: not left/right, which are ambiguous for Arabic), `keep_original` (bool, default false).
   - It splits at most `len(into) − 1` times, so the **rest stays in the last column** and nothing is lost: `from: start` gives "Abd El Rahman" as the last name of "Mohamed Abd El Rahman", and `from: end` keeps compound first names. Fewer parts leave empty cells (not a warning: a name with one word is normal).
   - A new name that already exists fails as `COLUMN_EXISTS` (`column`).
8. **`merge_columns`.** Params: `columns` (2–10, required, in order), `into` (required), `separator` (string, default one space), `skip_empty` (bool, default true: no double separators), `keep_originals` (bool, default false). `into` may reuse the name of a merged column only when the originals are dropped; otherwise `COLUMN_EXISTS`.
9. **`append_zip_tables`: the tables in one ZIP, appended.** Answers #3 without raising the 10-file limit, which bounds memory and time per run (S‑13).
   - Params: `pattern` (string, optional: a glob on the member path, e.g. `*.csv` or `2026/*.xlsx`), `sheet` (string, optional, for workbooks).
   - Members are read in natural path order (`2` before `10`), each detected by its bytes like an upload (`detect.py`), never by its extension alone, and parsed with its format's default parser. Tables are CSV, XLSX, XLS, JSON and XML; any other member (TXT, PDF, DOCX, PPTX, image, unknown) is skipped and named: `ZIP_MEMBERS_SKIPPED` (`count`, `names`: the first 20) goes to review. No table at all fails as `ZIP_NO_TABLES`.
   - Columns must match, as in `append_rows` (`COLUMNS_DIFFER`). A member's parse warnings carry its `member` in their params.
   - Limits: the ZIP limits already applied at upload (25 members, 200 MiB, ratio 100), `MAX_CELLS` on the result, and the 120 s node limit.
   - Lineage: `{file, file_id, member, row}`, which `LineageSource.member_path` already shows.
10. **Row counts per step (contract, additive):** `RunNode` gains `rows_in` and `rows_out` (optional integers, null for steps that don't output a table). The run screen can then show "1,240 → 312 rows" on a filter or dedupe step, so a step that drops rows is never silent. The engine records them from each step's table inputs and output; where exactly (handler result or engine store) is settled in code PR (f).
11. **Planner.** The AI planner already lists every registry contract in its system prompt, so the new operations reach it without code. `RULES` gains two lines: chain `filter_rows` steps for AND, and use `clean_text` before `compare` or `dedupe_rows` on Arabic keys. `tests/fixtures/planner_prompts.json` gains one case per new operation (EN and AR), drawn from scenarios #8–#14, #23 and #3. The TemplatePlanner gets no new template in Step 1. *(Changed 2026-12-25: seven templates, see `decisions.md`.)*

## Contract change (the CR PR)
Needs both developers and the `contract-change` label. All of it is additive within v1:
- `GET /operations` gains the 8 contracts above (ids, ports, `params_schema`, `title_key` `operations.<id>.title`).
- `operation_codes` gains `FILTER_VALUE_INVALID`, `FILTER_UNREADABLE`, `SORT_UNREADABLE`, `COLUMNS_NONE_LEFT`, `COLUMN_EXISTS`, `CLEAN_EMPTIED`, `ZIP_MEMBERS_SKIPPED` and `ZIP_NO_TABLES`, with EN/AR copy for the frontend to review. Reused: `COLUMN_MISSING`, `COLUMNS_DIFFER`, `TABLE_TOO_LARGE`.
- `RunNode` gains `rows_in` and `rows_out` (optional).
- No new endpoint, no change to existing fields, `Limits` unchanged.

**The frontend gets:** 8 operation titles and param labels (EN/AR), the 8 codes' copy, the forms (all widgets already exist: column pickers, ticked column lists, enums, booleans, text), and optionally the row counts on the run screen.

## Not in Step 1
- Expressions, computed columns, conditions across columns with OR: **Step 2b** (own parser, whitelist, `Decimal`, a security review).
- Lookup/join and group/pivot: **Step 2a**. The lineage design comes below, so it can be reviewed now.
- PDF table extraction (#6): needs layout analysis with its own design and limits; after Step 2, if real requests ask for it.
- Locale collation for sorting (ICU), fuzzy matching, regex filters (a regex is user-supplied code-like input with ReDoS risk; not without a review).
- Raising the 10-file limit.

## Step 2a lineage, for early review
Joined and grouped rows come from more than one source row. `Lineage.sources` is already a list, so the shape stays:
- **Join:** a joined row's lineage is the left row's sources plus the right row's (none for a left row with no match), and `ops` gains the join step. Internally: `{"left": {...}, "right": {...} | null, "ops": [...]}`.
- **Group/pivot:** a grouped row comes from many rows. Its lineage keeps the **first 100** source rows plus `rows: n`. The contract then needs one optional field, `Lineage.sources_total`, so the UI can say "and 2,140 more". That is the only Step 2a contract item for lineage.
- Today the lineage endpoint serves reconciliation report outputs only (a table export's rows answer 404). Serving lineage for table exports is a separate item, which the frontend can ask for in Step 1 or 2.

## Tests (per code PR, test-first)
- Each operation: params at the edges (empty table, one row, unreadable cells, missing column, name collisions), Arabic text (alef forms, harakat, tatweel, Arabic-Indic digits), lineage kept and stamped, and the warning or error code with its params.
- `filter_rows`: every test × `as`, including `between` bounds and unreadable cells going to review.
- `sort_rows`: stable order, empty last in both directions, numbers with both separator styles, multi-key priority.
- `append_zip_tables`: natural order, mixed members skipped and named, differing columns, a member over `MAX_CELLS`, a nested ZIP (refused at upload already).
- Row counts: `rows_in`/`rows_out` on table steps, null elsewhere, through the API.
- Planner: the new `planner_prompts.json` cases validate.
- Memory: `scripts/memory/peak.py` at `MAX_CELLS` for `sort_rows` and `dedupe_rows` (the two that hold keys for every row).

## Delivery
1. This design PR (docs only), reviewed by the frontend.
2. The CR PR: `contracts/` + `error-codes.json` + EN/AR copy + the generated types, label `contract-change`.
3. Code PRs, each under 400 lines: (a) `select_columns`, `clean_text`; (b) `filter_rows`; (c) `sort_rows`, `dedupe_rows`; (d) `split_column`, `merge_columns`; (e) `append_zip_tables`; (f) row counts + planner rules and cases.
4. Estimate: 1.5–2 weeks of backend work, as given on #1. If the CR is agreed before P19.6, it can land before go-live.
