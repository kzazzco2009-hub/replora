# Phase 14 design: formats batch A (TXT, XLSX, XLS, XML)

Status: **proposed** (Developer A, 2026-12-05). Phase 14 starts before G12 and G13 under Developer A's exception, on the same terms as Phase 13: design first, then test-first code in draft PRs. Nothing merges before G12 and G13.

Sources: `plan.md` P14.1–P14.5; `testing.md` T14.1–T14.6; `security.md` S‑38, S‑39 (and S‑30, S‑37 for detection and formula injection); decision D13 (stdlib and `Decimal`, no pandas).

## What exists today
- `app/files/detect.py` decides a file's type from its bytes: `csv`, `json` or `zip`. It refuses OLE files (old Office), markup and binaries.
- Operations `parse_csv` and `parse_json` turn bytes into a `Table` of strings with row lineage. `extract_member` reads one file from a ZIP. `export_csv` and `report_csv` write outputs and escape formulas (S‑37).
- The TemplatePlanner reads `FileFacts` (column names and kinds) through the same parsers. `POST /drafts` accepts only `csv` and `json` files.

## Dependencies
All three are pure Python with no native code, so the Vercel bundle stays small. Each was checked on Python 3.14 in a spike.

| Package | Version | Licence | Use |
|---|---|---|---|
| `openpyxl` (+ `et-xmlfile`) | 3.1.5 (+ 2.0.0) | MIT | read XLSX (read-only mode), write XLSX |
| `xlrd` | 2.0.2 | BSD | read XLS (BIFF) |
| `defusedxml` | 0.7.1 | PSF | parse XML with DTDs and entities forbidden (S‑38) |
| `xlwt` (dev only) | 1.3.0 | BSD | write `.xls` test fixtures; never imported by `app/` |

## Decisions
1. **Detection** (`detect.py`, extension and content type still never trusted):
   - ZIP bytes containing `[Content_Types].xml` and `xl/workbook.xml` give **`xlsx`**. A macro-enabled workbook (`xl/vbaProject.bin`, or a `macroEnabled` content type) is refused with **`FILE_MACROS`** (S‑39: `.xlsm` is rejected). A workbook goes through the existing ZIP checks: uncompressed total, compression ratio and a part count of 1,000. A workbook is a ZIP too, so this stops a decompression bomb inside it.
   - OLE bytes (`D0 CF 11 E0`): **`xls`** if `xlrd` finds a workbook. **`FILE_ENCRYPTED`** if the workbook is password-protected; this also covers an encrypted XLSX, which is an OLE file with an `EncryptionInfo` stream. Anything else (DOC, PPT, MSG) stays `FILE_TYPE_UNSUPPORTED`.
   - Text starting with `<`: **`xml`** if `defusedxml` parses it with DTDs, entities and external references forbidden, and the root is not `html` or `svg`. A DTD or an entity gives **`FILE_UNSAFE`**, a parse error gives `FILE_CORRUPT`, and HTML or SVG stay `FILE_TYPE_UNSUPPORTED`.
   - Other text: `csv` when the sniffer finds `,`, `;` or tab and the first line has at least 2 fields; otherwise **`txt`**. Text decoding adds UTF-16 and UTF-32 with a BOM to today's UTF-8 and Windows-1256.
   - A ZIP may contain `xlsx`, `xls`, `xml` and `txt` members; a nested plain ZIP is still refused.
2. **One string table for every format.** Cells become strings, as in CSV, so the operations downstream stay the same:
   - numbers become plain decimals (`10`, not `10.0`; no exponent);
   - dates become ISO `YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` with a time. The 1900 and 1904 epochs come from the workbook;
   - booleans become `TRUE` and `FALSE`; empty cells become `""`.

   The header is the first non-empty row. Duplicate headers fail, as in CSV.
3. **Operations** (all version 1, registered in `app/ops/registry.py`):

   | Id | Params | Output |
   |---|---|---|
   | `parse_txt` | `mode`: `lines` (default) or `delimited`; `delimiter` (`,` `;` tab `\|`, sniffed if left out) | one column `line`, or the delimited columns (CSV rules and warnings) |
   | `parse_xlsx` | `sheet` (name; default the first visible sheet) | `table` |
   | `parse_xls` | `sheet` (as above) | `table` |
   | `parse_xml` | `record_path` (slash-separated local names, for example `orders/order`; default the repeated children of the root) | `table` |
   | `export_xlsx` | none | `OutputFile` (`xlsx`) |

   Lineage per row: `{file, file_id, sheet, row}` for spreadsheets, `{file, file_id, record}` for XML, and `{file, file_id, line}` for TXT lines (`row` in delimited mode, as in CSV).

   XML records: attributes and leaf elements become columns, and nested elements flatten to dotted names (`customer.city`), as in JSON. A leaf keeps its text and its attributes (`amount`, `amount.currency`).
4. **No silent fidelity loss** (P14.5, T14.5). Every loss is an operation warning in `params`:
   - `SHEET_FORMULAS`: formulas were read as their cached values (`cells`, `uncached`; a formula without a cached value becomes `""`);
   - `SHEET_MERGED`: merged ranges, with the value only in the top-left cell (`ranges`);
   - `SHEETS_IGNORED`: other sheets, hidden ones included, were not read (`sheets`);
   - `SHEET_CELL_ERRORS`: error cells such as `#N/A` became `""` (`cells`);
   - `XML_NESTED_SKIPPED`: repeated child elements (lists) inside a record were skipped (`fields`);
   - `XML_ELEMENTS_IGNORED`: root children beside the records, such as a `<meta>` block (`elements`, `count`);
   - `XLSX_CHARACTERS_REMOVED` (`export_xlsx`): control characters the format can't hold were removed (`cells`, `count`);
   - `XML_FIELDS_MIXED`: records with different fields were padded with `""`, like `JSON_KEYS_MIXED`.

   Lists name the first 20 cells or ranges, and `count` gives the total. Under the default review policy, any warning stops the run at `NEEDS_REVIEW` with the loss named; the run continues only if the plan's `review_policy.on_warning` is `continue`.

   How the losses are found: read-only `openpyxl` sees neither formulas nor merged ranges, so one streaming `defusedxml` pass over the sheet XML finds them. `xlrd` doesn't say which cells were formulas, so the sheet's BIFF `FORMULA` records are walked. Read-only `openpyxl` also stops at the sheet's declared size, silently, so the size is reset before reading.
5. **Failures** are operation codes:
   - spreadsheets: `SHEET_EMPTY`, `SHEET_NOT_FOUND`, `SHEET_DUPLICATE_HEADER`, `SHEET_TOO_LARGE` over 1,000,000 cells (T14.2: 1,000,000 passes, 1,000,001 fails; checked by the declared size, then while reading), and `SHEET_INVALID` for a damaged, password-protected or unsafe workbook;
   - every other table (CSV, TXT, JSON, XML): `TABLE_TOO_LARGE` over 1,000,000 cells, counted before the rows are built (S‑13 memory guard, 2026-12-10).
     XML is counted before its tree is built, as its tag count divided by 4 (a cell such as `<amount>5</amount>` is 2 tags, plus its record's). So a deeply nested file, with more than 4 tags per cell, can be refused with fewer than 1,000,000 real cells. The fix for the user is the same: split the file.
   - XML: `XML_INVALID`, `XML_NO_RECORDS`, `XML_RECORD_PATH_NOT_FOUND`, `XML_DUPLICATE_FIELD` (two namespaces give the same local name), and `XML_TOO_DEEP` past 100 levels;
   - TXT: `TXT_EMPTY`.
6. **XLSX output** (`export_xlsx`): written with `openpyxl` in write-only mode, one sheet. Every cell is written as a string cell with `quotePrefix`, so a value starting with `=` is never a formula (T14.6, S‑37). A number keeps its plain form as text, as in CSV. The download is `<output>.xlsx`, served like every output as an `application/octet-stream` attachment with `nosniff`. `GET .../preview` reads CSV outputs only, so an XLSX output's preview is a 422, as for JSON and ZIP today.
7. **Templates and drafts:** `POST /drafts` accepts `xlsx`, `xls`, `xml` and `txt` files. The TemplatePlanner picks the parser by format with default params: first visible sheet, the auto record path, and `lines` for TXT. `FileFacts.format` gains these values. Reports stay CSV; `export_xlsx` is offered to the AI planner and to manual edits.
8. **Not in Phase 14:** XML into `StructuredObjectArtifact`. P14.4 allows tabular *or* structured output; Phase 14 gives tabular, and nested data is reported, not lost. No formula evaluation and no macros, ever (S‑39).

## Contract change (Change Request, `api_contract.md` §9)
Needs both developers and the `contract-change` label. The frontend gets these:
- `DetectedType` (`File.detected_type`, the `GET /files?type=` filter, and ZIP members) gains `xlsx`, `xls`, `xml` and `txt`.
- `rejection_codes` gains `FILE_MACROS`, `FILE_ENCRYPTED` and `FILE_UNSAFE`.
- `operation_codes` gains the warning and failure codes in decisions 4 and 5.
- New operation ids for `GET /operations`: the frontend translates `operations.<id>.title` and the parameter labels.

No route or schema shape changes beyond the enum values.

## PR plan (each test-first, each a draft until G12 and G13)
1. This design.
2. CR: the `DetectedType` values, every new code in `error-codes.json` and `OperationCode`, regenerated `openapi.json`. No behaviour change, so the frontend can start the copy.
3. Detection: XLSX (with the ZIP checks), XLS, XML, TXT, and the three rejections. Adds `openpyxl`, `xlrd` and `defusedxml`, plus `xlwt` (dev).
4. `parse_txt` (T14.1).
5. `parse_xlsx` (T14.2).
6. `parse_xls` (T14.3).
7. `parse_xml` (T14.4, S‑38).
8. `export_xlsx` and its download type (T14.6).
9. Drafts and the TemplatePlanner on the new formats, and one end-to-end pipeline per format (T14.5).

## Tests
- T14.1–T14.5 as in `testing.md`. Every fixture is built in the tests: `openpyxl` and `xlwt` for workbooks, literal bytes for XML and TXT. No binary fixtures are committed.
- T14.6's "opens in Excel and LibreOffice" is a manual check, logged in the session log.
- S‑38: XXE (`SYSTEM` entity), billion laughs, external DTD and parameter entities are each refused at upload (`FILE_UNSAFE`) and again by `parse_xml`.
- S‑39: an `.xlsm` is refused, nothing is ever evaluated (formulas come out as cached values), and the workbook is opened read-only.
