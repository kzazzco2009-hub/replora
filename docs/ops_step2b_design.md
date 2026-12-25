# Operations v2, Step 2b design: a calculated column

Status: **built** (2026-12-25), for the owner's review in the PR. The plan (own parser, whitelist,
`Decimal`, a security review) was accepted in #1 7690978322.

Scenarios (request set v0): #17 add 14% VAT, #19 margin per product, #21 flag payments more than
30 days late. With Steps 1 and 2a that makes **20 of 30**, plus #4 partly.

## The operation
`compute_column` version 1, `table` → `table`. Params: `into` (the new column's name) and `formula`
(text, at most 500 characters, `format: "formula"`). The new column is the last one. Rows, their
order and their lineage do not change.

## The language
| Part | Meaning |
|---|---|
| `[price]` | the cell of that column; a bracket inside a name is doubled: `[a]]b]` |
| `12.5`, `14%`, `"late"` | a number, a percentage, a text (a quote inside is doubled) |
| `+ - * /`, `( )` | exact decimal arithmetic, 34 digits |
| `= <>` | numbers when one side is a number, otherwise text without the spaces around it |
| `< <= > >=` | always numbers, so 999 is never "more" than 1000 |
| `and or not` | join conditions; the right side is read only when needed |
| `round(x, places)` | half away from zero, as in Excel; 0 to 10 places |
| `abs(x)`, `days(from, to)` | dates are `YYYY-MM-DD`; the template adds `normalize` first |
| `if(test, a, b)` | both answers are numbers or both are text |

- **Checked before approval.** The validator parses the formula, so one that can't be read is
  `PARAM_INVALID` with the rule `format` in the draft. The form also names a column the file lacks.
- **Empty cells:** a calculation that needs an empty cell gives an empty cell, without a warning.
- **Cells that don't fit** (text in arithmetic, a wrong date, a division by zero, more than 34
  digits) give an empty cell and stop for review with `FORMULA_UNREADABLE`.
- Results are plain digits, at most 10 decimals, without trailing zeros.

## Security review
| Risk | Answer | Test |
|---|---|---|
| Code execution (A05) | A formula becomes a tree of our own functions. There is no `eval`, `exec`, `compile`, `getattr` or import, and no way to name anything but four functions | `test_code_is_not_a_formula` (18 attempts), `test_the_module_never_runs_text_as_code` |
| Stack exhaustion | at most 500 characters, 40 levels, counted for nesting and for long chains | `test_a_huge_formula_is_refused_quickly` |
| Slow token patterns | the alternatives of each pattern start with different characters; hostile inputs answer in under 0.5 s | same test |
| Huge numbers | 34 digits, exponents limited to ±99, a longer cell is refused, never rounded silently | `test_a_number_can_never_grow_without_limit` |
| Long runs (S-13) | no loops or recursion in the language. 100,000 rows: 0.9 s for VAT, 1.8 s for a margin, 14.7 s for a formula of 38 parts; the node timeout (120 s) stops worse | measured |
| Spreadsheet formulas in the output (S-37) | results pass through the same CSV and XLSX escaping as every cell | `test_a_result_that_looks_like_a_spreadsheet_formula_is_escaped` |
| Formulas written by the AI planner | still data: the same parser, shown in the step's panel on the review page (new in this PR: until now no setting was shown there), bound to the approved `plan_hash` | `test_a_broken_formula_is_refused_before_anyone_approves_it` |

## Known limits
- One formula, one column. Two columns need two steps, which a template user can't add yet (the
  "add a step" editor).
- Function names are English and the decimal mark in a formula is `.`; cells may use either style.
- Browsers can show a formula that mixes Arabic text and numbers out of order while it is typed.
  What is saved is right, and the examples under the field are shown correctly.
