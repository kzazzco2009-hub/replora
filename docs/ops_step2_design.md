# Operations v2, Step 2: design

Step 2 follows Step 1 (`ops_step1_design.md`, code in #485). Its items, in order:

1. **Drafts for every file format, and ZIPs** (this document, agreed on #1 as Step 2's first item).
2. Step 2a: lookup/join and group/pivot (lineage designed in `ops_step1_design.md`).
3. Step 2b: expressions and computed columns (own parser, a security review).

## Item 1: drafts for every file format, and ZIPs

### Problem
**(a) A bug: an AI draft with a file that isn't CSV or JSON answers 500.** Proven on
`feat/ops-step1-b` `2ec92e86` (and on `main`, same code) with a one-file probe: a TXT file sent
with `planner: "ai"` gives **500** with the AI on and with it off. The traceback ends in
`app/ops/shared.py:45`: `SharedFile.format` is `Literal["csv", "json"]`, but `create_draft` builds
a `SharedFile` for every file of an AI request (`drafts.py:89`, before it knows whether the AI is
on), and drafts accept nine formats since Phases 14 and 15. The same happens for XLSX, XLS, XML,
PDF, DOCX and PPTX, and with Phase 16 for PNG, JPEG and WEBP. A second fault sits behind it:
`shared_file` reads every file as a table, but a PDF, DOCX or PPTX parses to a document.
In production the frontend sends only `planner: "template"` (`NEXT_PUBLIC_AI_PLANNER` is unset),
so users meet it only through the API or where the AI is on. No data leaves; it is an
unhandled error.

**(b) A gap: a ZIP never reaches a planner.** `_facts` refuses any file without a parser, and a
ZIP has none, so a draft with a ZIP is 422 `INVALID` (`detected_type: zip`) for both planners.
`append_zip_tables` (Step 1) runs only in a saved or hand-built workflow. Request #3 ("one CSV from
all the sheets in this ZIP") can't be planned, and production plans with templates only.

### Decisions
1. **Fix (a) first, on its own** (a bug-fix PR, test-first, before the rest): `shared_file` is
   built from `file_facts`, so it covers every format the drafts accept. `SharedFile.format`
   becomes `FileFormat`, and `SharedFile` gains `reads` (`table`, `text` or `scan`), the same
   value the template planner already uses. Row count and samples come from the table that
   `file_facts` read: a document's text lines are its rows. A scan (Phase 16) is never read in a
   draft (no OCR there), so its `row_count` is `null` and it has no samples. The "header looks like
   data" check stays, for `reads: table` only (text and scan columns are fixed names).
2. **A ZIP reads as one table: the result of `append_zip_tables`.** `file_facts` for a ZIP runs
   the operation itself with default params (every table member, first visible sheet), so the
   facts are exactly what the run will start from: the appended columns, their kinds and
   uniqueness, the row count. `FileFormat` gains `zip`, and its chain is `("append_zip_tables",)`.
   No new template: a ZIP works wherever a table does. **extract_table** on a ZIP is request #3
   (one CSV of every table). **merge** appends it to other files, and **reconcile** compares it with
   another file.
3. **A ZIP that can't be one table is refused at the draft, with the operation's own code:**
   `ZIP_NO_TABLES` (no table member) and `COLUMNS_DIFFER` (members with different columns) are
   already in `error-codes.json` with EN/AR copy. They come back as 422 on `body.file_ids.<i>`,
   the same way an unreadable CSV does today. `ZIP_MEMBERS_SKIPPED` stays a warning on the draft.
4. **The input port is per operation.** Template inputs target port `file` today (`_input` in
   `template.py`); `append_zip_tables` reads port `archive`. An `INPUT_PORTS` map gives the first
   operation's port, defaulting to `file`.
5. **What the AI sees for a ZIP:** the same as for a table (columns, row count, samples by
   consent), plus **the member names** (at most 20 of the ≤ 25, each cut to 100 characters), so it can set
   `pattern` (for example "only the 2025 files"). That is new data leaving, so `sent_fields`
   gains `member_names` when a ZIP is sent. The disclosure lists it (S‑72), and the frontend
   needs one EN/AR label for it. The AI's column check (`_columns_known`) uses the appended
   columns.
6. **Cost:** a ZIP draft parses every table member once, like a run's first step. The ZIP has
   passed the upload limits (S‑32: ≤ 25 members, ≤ 200 MiB uncompressed), and the result is capped at `MAX_CELLS` (1,000,000).
   Step 1 measured the operation at `MAX_CELLS`: under 232 MiB (#486). A draft also counts
   against the draft rate limit, as now.

### Contract and copy
- **`openapi.json`: no change.** `SharedFile` and `FileFacts` are internal (neither is in the
  contract), `sent_fields` is a list of strings, and template ids and `DraftCreate` don't change.
  Not a formal Change Request, then, but the frontend reviews it because the copy changes and
  drafts give new 422 codes.
- **Frontend:** (1) one disclosure label, `member_names` (EN "File names inside ZIPs", AR to be
  agreed); (2) a draft can now answer 422 with `ZIP_NO_TABLES` or `COLUMNS_DIFFER` on a file (the
  error mapper already has both codes); (3) the upload step may offer a ZIP for the
  "extract table", "merge" and "reconcile" templates.

### Tests (test-first, in this order)
1. (a) For each of TXT, XLSX, XLS, XML, PDF, DOCX and PPTX: an AI draft with the AI off gives
   201 with a template draft (not 500); with a fake AI, the files it receives have the right
   `format`, `reads` and `columns`, and no samples without consent.
2. A ZIP of two CSVs with the same columns: `extract_table` plans
   `append_zip_tables → export_csv`, the input targets `archive`, the facts' row count is the sum,
   and the run's output equals the appended table.
3. A ZIP with different columns gives 422 `COLUMNS_DIFFER`; a ZIP of PDFs gives 422
   `ZIP_NO_TABLES`; a ZIP with a PDF and a CSV warns `ZIP_MEMBERS_SKIPPED`.
4. An AI draft with a ZIP sends `member_names` (capped) and lists it in `sent_fields`.
5. Reconcile with a ZIP and a CSV picks the key from the appended columns.
6. The planner eval (`planner_prompts.json`): two cases, EN and AR, for "one CSV from this ZIP".

### PRs
1. **Fix** (a): `shared.py`, `drafts.py`, tests (1).
2. **ZIP facts**: `facts.py`, `template.py` (`zip` chain, `INPUT_PORTS`), tests (2, 3, 5).
3. **AI**: `shared.py` member names, `prompt.py` `sent_fields`, tests (4, 6).

### Questions for the frontend
1. Is reading a ZIP as **one appended table** right for v1? A ZIP of unrelated files (an invoice
   CSV and a stock CSV) would then fail with `COLUMNS_DIFFER`, and the user splits the ZIP or
   uploads the files.
2. Is it OK to send **member names** to the AI? They are file names, like `file_names`, which is
   already sent.
3. Should the upload step say which templates take a ZIP, or should every template accept it and
   explain a refusal by its code?
