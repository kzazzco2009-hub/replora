# Operations v2, Step 2a design: lookup, group and pivot (Change Request draft)

Status: **built** (2026-12-25), after the design was approved in #498. The small differences are in
`decisions.md` (Ops v2, Step 2a). Measured peaks at the size limit, above the start: `group_rows`
167 MiB (211 with 100,000 groups), `pivot_table` 176 MiB, `lookup_columns` 303 MiB.

The plan was, like Step 1: this design, then one CR PR (contract + EN/AR copy), then
test-first code PRs. Step 2 item 1 (drafts for every format, and ZIPs) is `ops_step2_design.md`.

Sources: the owners' plan on #1 (accepted in 7690978322), the request set v0 (#1 7690990997),
the Step 2a lineage already written in `ops_step1_design.md`, `api_contract.md` §5 (the
`params_schema` subset: string, integer, boolean, enum, array of strings; no objects, no
`oneOf`). No model-generated code: every operation is a pure function with typed params.

## Scenarios
| # | Request | After Step 2a |
|---|---|---|
| 18 | Look up each order's customer city from a customers file (VLOOKUP) | `lookup_columns` |
| 15 | Total sales per branch per month | `group_rows` |
| 16 | Pivot: products by month | `pivot_table` |
| 4 | Three-way match: purchase order, receipt, invoice | **partly:** `lookup_columns` brings the receipt and invoice columns onto each PO line, then `compare` checks one pair. Checking qty and amount on one row needs Step 2b (a condition across columns) |

Coverage after Step 1 is 14 of 30. Step 2a adds 3 full scenarios (#15, #16, #18), so **17 of 30**,
plus #4 partly.

## Decisions
1. **Three operations, version 1.**

| Operation | Ports | Params |
|---|---|---|
| `lookup_columns` | `table` + `lookup` → `table` | `key` (column of `table`), `lookup_key` (column of `lookup`, default the same name), `columns` (columns of `lookup` to bring, at least 1), `match` (`exact`, `ignore_case`) |
| `group_rows` | `table` → `table` | `by` (1–3 columns), `period` (`none`, `day`, `month`, `year`), `period_column` (a date column, needed unless `period` is `none`), `sum`, `average`, `min`, `max` (lists of number columns), `count` (boolean, default true) |
| `pivot_table` | `table` → `table` | `rows` (one column), `columns` (one column), `period` (as above, for the `columns` column), `value` (a number column), `function` (`sum`, `count`, `average`, `min`, `max`) |

   Every param fits the subset: one aggregate per list (`sum: ["amount"]`) instead of a list of
   objects. Column params carry `x-replora-widget: column`; `lookup_key` and `columns` pick
   from the `lookup` port.

2. **`lookup_columns` is many-to-one, so it can't multiply rows.** The output has exactly the
   rows of `table`, in their order, plus the brought columns at the end. This is a VLOOKUP, not
   a SQL join:
   - **A key that appears twice in `lookup`** fails the step with `LOOKUP_KEY_DUPLICATED`
     (`keys`: the first 20). Picking one silently would hide a data problem; the user dedupes
     first (`dedupe_rows`, Step 1).
   - **A row with no match** keeps empty cells and is counted in a `LOOKUP_UNMATCHED` warning
     (`count`, `keys`: the first 20). It **stops for review** like other data-quality warnings;
     the user can continue.
   - **Keys match** after trimming spaces, as text; `ignore_case` also folds case. No other
     folding happens here: Arabic letter forms and digits are cleaned before it with
     `clean_text` (Step 1). The planner rules say so.
   - **A brought column whose name is already in `table`** fails with `COLUMN_EXISTS` (Step 1's
     code); rename it first with `map_columns`.
   - A full or many-to-many join is **not** in Step 2a: it can multiply rows past `MAX_CELLS`,
     and no scenario needs it.

3. **`group_rows`: one row per group, in first-appearance order**, which is stable and
   deterministic; `sort_rows` orders it afterwards.
   - Output columns: the `by` columns, then the period column (`2026-03` for a month, `2026` for a
     year, `2026-03-14` for a day), then `count`, then `<column> (sum)`, `<column> (average)` and so
     on. The suffix is fixed English text inside parentheses, so it is the same in every locale.
     `map_columns` renames it (question 2).
   - **Numbers are exact:** `numbers.read_decimal` (both separator styles, Arabic-Indic digits,
     `(20)` negatives) and `Decimal` arithmetic, written back as plain digits (no exponent, no
     thousands separator). An average is rounded half-even to 4 decimal places, with trailing
     zeros removed.
   - **Unreadable cells** (text in a number column, a date that doesn't parse) are left out of the
     group's figures and warn `GROUP_UNREADABLE` (`column`, `count`, `rows`: the first 20). That
     stops for review, as `FILTER_UNREADABLE` does. Empty cells are not counted and don't warn.
   - **Group keys:** an empty key is its own group. Keys are trimmed text, so "Cairo" and "cairo"
     are two groups unless `clean_text` folds case first.
   - **Dates:** read with `dates.read_dates` for the whole column, so a column that is ambiguous
     between DMY and MDY goes to review exactly as in `normalize` (the existing
     `DATE_AMBIGUOUS` path).

4. **`pivot_table`:** one row per distinct `rows` value (first-appearance order). There is one
   column per distinct `columns` value: periods in calendar order, other values in
   first-appearance order. Each cell holds the aggregate of `value` for that pair, or is
   **empty when no row has that pair** (empty, not 0, so "no data" stays visible).
   - At most **100 value columns**, so a pivot on an ID column can't make a table 10,000 columns
     wide. Over that, it fails with `PIVOT_TOO_MANY_COLUMNS` (`count`, `limit`).
   - `count` needs no `value`. Unreadable cells behave as in `group_rows` (`GROUP_UNREADABLE`).

5. **Lineage** (as written in `ops_step1_design.md`):
   - **Lookup:** a row keeps its `table` sources plus the matched `lookup` row's sources.
   - **Group and pivot:** a row keeps the **first 100** source rows plus their total. The
     contract gains one optional field, **`Lineage.sources_total`** (integer, null when every
     source is listed), so the UI can say "and 2,140 more".
   - Lineage for table exports is still not served (only reconciliation reports). The frontend
     asked for it with Step 2a (#473 answer 4), so it is item 6 below.

6. **Lineage for table exports.** `GET …/outputs/{id}/rows/{row}/lineage` answers for table
   exports (CSV, XLSX) as it does for reports. Today it reads the export's parent comparison
   report and is a 404 otherwise (`outputs.py`, `get_row_lineage`). The export's parent table
   artifact already stores every row's lineage (`Table` serializes `columns`, `rows`,
   `lineage`), so the endpoint reads that parent the same way. No new endpoint and no new fields
   beyond `sources_total`. Without this, a grouped total can't be traced to its rows, which was
   the point of the lineage design.

7. **Memory and limits:** `lookup_columns` holds one dict of `lookup` keys (at most
   `MAX_CELLS` cells in all). `group_rows` and `pivot_table` hold one accumulator per group. All
   three check `within_cap` before building the output (`TABLE_TOO_LARGE`, S‑13). Each is
   measured at `MAX_CELLS` with `scripts/memory/ops_peak.py`, as Step 1's were (#486: under
   232 MiB).

## Contract change (the CR PR)
- `operation_codes`: `LOOKUP_KEY_DUPLICATED` (failure), `LOOKUP_UNMATCHED` (warning),
  `GROUP_UNREADABLE` (warning), `PIVOT_TOO_MANY_COLUMNS` (failure). Reused: `COLUMN_MISSING`,
  `COLUMN_EXISTS`, `TABLE_TOO_LARGE`, `DATE_AMBIGUOUS`.
- `Lineage.sources_total`: optional integer.
- EN/AR copy: 3 operation titles, their param and option labels, and the 4 codes.
- No new endpoint, no change to existing fields, `Limits` unchanged.

## Tests (test-first, per code PR)
- `lookup_columns`: match, no match (empty cells, warning, review), a duplicated lookup key
  (failure with keys), `ignore_case`, spaces trimmed, Arabic keys after `clean_text`, a name
  collision, row order and count kept, lineage from both sides.
- `group_rows`: sum, average, min, max and count on Arabic-Indic digits and both separator
  styles, `(20)` negatives, exact `Decimal` (`0.1 + 0.2` gives `0.3`), unreadable cells
  (warning, left out), empty keys, period month/year/day, an ambiguous date column (review),
  first-appearance order, lineage capped at 100 with `sources_total`.
- `pivot_table`: empty cells for missing pairs, period columns in calendar order, the
  100-column limit, `count` without `value`.
- Lineage endpoint: a grouped CSV export's row gives its sources and `sources_total`.
- Memory at `MAX_CELLS` for all three.
- Planner: `planner_prompts.json` cases, EN and AR, for #15, #16 and #18; rules for lookup's
  duplicates and `clean_text` before matching Arabic keys.

## Delivery
1. This design PR (docs only).
2. The CR PR (`contracts/`, `error-codes.json`, EN/AR copy, generated types), label
   `contract-change`.
3. Code PRs, each under 400 lines: (a) `lookup_columns`; (b) `group_rows`; (c) `pivot_table`;
   (d) `sources_total` + lineage for table exports; (e) planner rules and cases.
4. Estimate: about 1.5 weeks of backend work after the CR is agreed.

## Questions for the frontend
1. **How do template-only users reach these operations?** Production plans with templates
   only (AI off, decision 2026-12-04), and no template uses a Step 1 or Step 2a operation. Can
   the draft screen add a step after the template's steps (choose an operation, fill its form),
   or should we add templates (for example "look up columns from a second file" and
   "summarize by column")? This question also applies to Step 1, which is coded.
2. **Aggregate column names:** is `amount (sum)` right in both languages, or should the suffix
   follow the user's locale (`amount (المجموع)`)? A localized name would make the same workflow
   give different column names per user, which breaks a saved workflow's later steps; we
   suggest the fixed form plus `map_columns`.
3. **`LOOKUP_UNMATCHED` stops for review:** agreed, or should it only warn? Unmatched rows are
   often expected (new customers).
4. Is **100** the right limit for pivot columns?
