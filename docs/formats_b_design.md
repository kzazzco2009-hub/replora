# Phase 15 design: formats batch B (PDF text, DOCX, PPTX, and DOC per D5)

Status: **proposed** (Developer A, 2026-12-05). Phase 15 starts before G12, G13 and G14 under Developer A's go (2026-12-05), on the same terms as Phases 13 and 14: design first, then test-first code in draft PRs stacked on Phase 14. Nothing merges before those gates.

Sources: `plan.md` P15.1–P15.5; `testing.md` T15.1–T15.4; `security.md` S‑41, S‑42 (and S‑30, S‑38, S‑39 for detection, XML and macros); decision **D5** (DOC: deferred, "convert to DOCX first" guidance); D13 (stdlib, no pandas). Builds on `formats_design.md` (Phase 14).

## What exists after Phase 14
- `detect.py` allows `csv`, `json`, `txt`, `xml`, `zip`, `xlsx` and `xls`. It refuses PDF by its magic bytes, OLE files other than XLS, and macro-enabled workbooks (`FILE_MACROS`).
- Every parser outputs a string `TabularArtifact` with row lineage, so every table operation downstream works on any format.
- `ArtifactType` already has `TextDocumentArtifact` and `PresentationArtifact` (P1.1), but no operation produces or reads them yet.

## Dependencies
| Package | Version | Licence | Use |
|---|---|---|---|
| `pypdf` | 7.2.0 | BSD-3-Clause | read PDF text; pure Python, no dependencies |

**DOCX and PPTX use no new package.** Both are ZIPs of XML, so they are read with `zipfile` and `defusedxml` (already used for XML in Phase 14). This is a change from the packages the plan names (P15.2 `python-docx`, P15.3 `python-pptx`), for three reasons:
- **Size:** those packages pull in `lxml` (9 MB native), Pillow (15 MB) and XlsxWriter, all inside the Vercel bundle (P8.8).
- **Safety:** they parse with `lxml`, not with `defusedxml`. With `defusedxml`, one XML path refuses DTDs and entities everywhere (S‑38).
- **Scope:** we only read paragraphs, tables and slide text, which is a small part of either format.

Checked on Python 3.14.10 in a spike.

## Decisions
1. **Detection** (`detect.py`; the extension and the content type are still never trusted):
   - `%PDF-` bytes give **`pdf`**. `pypdf` must open the file. A PDF that needs a password to open is **`FILE_ENCRYPTED`**; one locked only by an owner password (it opens without one, with printing or copying limited) is decrypted with the empty password and read (2026-12-14), and a file it can't read at all is `FILE_CORRUPT`. Moved out of `REFUSED_MAGIC`.
   - A ZIP holding `[Content_Types].xml` and `word/document.xml` is **`docx`**. One holding `ppt/presentation.xml` is **`pptx`**. A macro-enabled package (`vbaProject.bin` anywhere, or a `macroEnabled` content type: `.docm` and `.pptm`) is **`FILE_MACROS`** (S‑42). Both still pass the ZIP checks (total size, ratio, 1,000 parts).
   - An OLE file with a `WordDocument` or `PowerPoint Document` stream is **`FILE_LEGACY_OFFICE`**, a new rejection code. Its message (D5): *"Old Word and PowerPoint files (.doc, .ppt) aren't supported. Save the file as .docx or .pptx and upload it again."* An encrypted OOXML package stays `FILE_ENCRYPTED`, as in Phase 14.
   - A ZIP may contain `pdf`, `docx` and `pptx` members.
2. **Two internal data shapes**, stored as UTF-8 JSON with a `version`:
   - `TextDocumentArtifact`, format `document`: `{"version": 1, "blocks": [{"text", "page"|"paragraph"|"slide", "style"?}], "tables": [[[cell, ...], ...], ...]}`. A block is a PDF page's text, a DOCX paragraph or a slide's text. `style` is `heading`, `list` or absent.
   - `PresentationArtifact`, format `presentation`: `{"version": 1, "slides": [{"slide", "title", "texts": [...], "notes", "tables": [...]}]}`.

   Text keeps the **logical order** of the file (XML order for DOCX and PPTX), so Arabic stays in reading order (T15.2).
3. **Operations** (version 1, registered in `app/ops/registry.py`):

   | Id | Input | Params | Output |
   |---|---|---|---|
   | `parse_pdf` | `RawFile` (pdf) | none | `text`: TextDocument, one block per page |
   | `parse_docx` | `RawFile` (docx) | none | `text`: TextDocument (paragraphs in body order, text boxes included, and the tables) |
   | `parse_pptx` | `RawFile` (pptx) | `notes` (boolean, default `true`) | `slides`: Presentation |
   | `presentation_text` | Presentation | none | `text`: TextDocument, one block per slide (title, texts, then notes) |
   | `document_table` | TextDocument | `table` (1-based, default 1) | `table`: Tabular, header = first row |
   | `presentation_table` | Presentation | `slide` (default: the first slide with a table), `table` (default 1) | `table`: Tabular |
   | `text_lines` | TextDocument | none | `table`: Tabular, columns `page`, `paragraph` or `slide`, plus `text`, one row per block |

   `text_lines` is how text reaches the table operations and `export_csv`. Lineage per row is `{file, file_id, page}`, `{…, paragraph}` or `{…, slide}`, plus `table` and `row` for tables (P15.5).
4. **No silent loss** (as P14.5). Each of these is a warning, so under the default review policy the run stops at `NEEDS_REVIEW` with the loss named (P15.5, "low confidence"):
   - `PDF_PAGES_WITHOUT_TEXT`: some pages have no text layer, probably scanned (`pages`, the first 20, plus `count`);
   - `PDF_TEXT_ORDER_UNCERTAIN`: Arabic text was found in a PDF. PDFs store glyphs in visual order, so extraction may reverse words (`pages`). PR 4 checks what `pypdf` really gives. If it's always right, this warning is dropped;
   - `DOCX_OBJECTS_IGNORED` and `PPTX_OBJECTS_IGNORED`: embedded objects, images, charts or SmartArt were skipped (`count`; S‑42 "embedded OLE objects are ignored with a warning");
   - `DOCX_PARTS_IGNORED`: headers, footers, footnotes, endnotes or comments were not read (`parts`);
   - `TABLE_MERGED_CELLS`: merged table cells, with the value only in the first cell (`cells`);
   - `TABLES_IGNORED`: the document or slide has other tables that were not read (`count`).
5. **Failures** (operation codes):
   - PDF: `PDF_NEEDS_OCR` (no page has text: the "needs OCR" message, T15.1), `PDF_TOO_MANY_PAGES` (over **100**; 100 passes, 101 fails), `PDF_TIMEOUT` (extraction past **60 s**, checked between pages; S‑41's parser timeout), `PDF_INVALID` (damaged beyond `pypdf`'s repair; a broken xref that `pypdf` rebuilds is not a failure, T15.1);
   - `DOCUMENT_EMPTY` (no text in a DOCX, PPTX or document), `DOCUMENT_INVALID` (damaged XML parts);
   - `TABLE_NOT_FOUND` (no such table or slide), `TABLE_DUPLICATE_HEADER`.
6. **PDF safety** (S‑41): `pypdf` only reads. JavaScript, actions, forms and attachments are never run or extracted. Pages over 100 aren't read: the page count is checked first. Fonts with broken encodings give replacement characters, never an exception.
7. **Templates and drafts:** `POST /drafts` accepts `pdf`, `docx` and `pptx`. A new template, **"Extract text to CSV"**: `parse_*` → (`presentation_text`) → `text_lines` → `export_csv`. A second one, **"Extract a table to CSV"**: `parse_docx` or `parse_pptx` → `document_table` or `presentation_table` → `export_csv`. Reconciliation templates accept a document table as one side.
8. **Not in Phase 15:** PDF tables (`pdfplumber`, plan P15.1 "or") and OCR (Phase 16, D6). DOC and PPT conversion waits for a container worker (D5 "revisit").

## Contract change (Change Request, `api_contract.md` §9)
Needs both developers and the `contract-change` label. The frontend gets:
- `DetectedType` gains `pdf`, `docx` and `pptx`.
- `rejection_codes` gains `FILE_LEGACY_OFFICE` (AR and EN copy, as in decision 1).
- `operation_codes` gains the codes in decisions 4 and 5.
- New operation ids for `GET /operations`, and two new templates for `GET /templates`. The frontend translates titles, parameter labels and the template copy.

No route or schema shape changes beyond the enum values. Two decisions go to `decisions.md`: DOCX and PPTX without their libraries, and D5 carried out as `FILE_LEGACY_OFFICE`.

## PR plan (each test-first, each a draft until G12, G13 and G14)
1. This design.
2. CR: the `DetectedType` values, the codes in `error-codes.json` and `OperationCode`, and regenerated `openapi.json`. No behaviour change.
3. Detection: PDF (adds `pypdf`), DOCX, PPTX, `.docm` and `.pptm`, and `FILE_LEGACY_OFFICE` (T15.4).
4. `parse_pdf` (T15.1, S‑41).
5. `parse_docx` and `document_table` (T15.2, S‑42).
6. `parse_pptx`, `presentation_text` and `presentation_table` (T15.3).
7. `text_lines`, drafts, the two templates, and one end-to-end pipeline per format (P15.5).

## Tests
- T15.1–T15.4 as in `testing.md`. Fixtures are built in the tests: DOCX and PPTX as small hand-written ZIPs of XML, and PDFs with `pypdf`'s writer or literal bytes. No binary fixtures are committed.
- S‑41: a PDF that needs a password to open is refused (an owner-password-only PDF is read), a PDF with `/OpenAction` JavaScript is read as text only, 101 pages fail, and the timeout is reached with a fake clock.
- S‑42: `.docm` and `.pptm` are refused, and an embedded OLE object gives `DOCX_OBJECTS_IGNORED`.
- S‑38 again: a DTD or entity inside `word/document.xml` is refused (`DOCUMENT_INVALID`).
