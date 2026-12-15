# Phase 16 design: images and OCR (P16.1–P16.4)

Status: **proposed** (Developer A, 2026-12-08). Phase 16 is written ahead of its gate under Developer A's go (2026-12-08), on the same terms as Phases 14 and 15: design first, then test-first code in draft PRs stacked on Phase 15. Nothing merges before G13, G14 and G15.

Sources: `plan.md` P16.1–P16.4; `testing.md` T16.1–T16.4; `security.md` S‑43 (and S‑13 time limits, S‑35 no network from operations); decision **D6** (RapidOCR in-process; thresholds final 2026-12-08, #387); `ocr_d6_decision.md`; `reports/d6-ocr-spike.md` (branch `spike/d6-rapidocr`). Builds on `formats_b_design.md` (Phase 15).

## What exists after Phase 15
- `detect.py` refuses PNG and JPEG by their magic bytes (`REFUSED_MAGIC`); WEBP is refused as "not text".
- `parse_pdf` gives one `TextDocument` block per page and fails with `PDF_NEEDS_OCR` when no page has text.
- `TextDocument` blocks name where they came from (`page`, `paragraph` or `slide`); `text_lines` turns them into a table.
- Handlers are pure (`inputs`, `params`): no run-level state is shared between nodes.

## Dependencies
| Package | Version | Licence | Use |
|---|---|---|---|
| `pillow` | pinned at PR 3 | MIT-CMU | open and check images (P16.1, S‑43) |
| `rapidocr[rtl]` | 3.10.0 | Apache-2.0 | OCR pipeline; English PP-OCRv6 models in the wheel |
| `onnxruntime` | 1.32.0 | MIT | runs the models |

`rapidocr` also brings `opencv-python-headless`, `numpy`, `shapely`, `pyclipper` and `python-bidi`. All have cp314 or pure wheels for Linux x86-64 (spike, step 1). **Bundle:** about 320 MB with today's app, under Vercel's 500 MB limit for Python (spike, section 4).

**Arabic models (12 MB) are not in the wheel.** RapidOCR downloads them on first use, which would be a network call from an operation (S‑35) into a read-only filesystem. Instead, `uv run python -m app.ocr.models` downloads the two files RapidOCR's own manifest names, `ch_PP-OCRv5_det_mobile.onnx` and `arabic_PP-OCRv5_rec_mobile.onnx`, checks them against the **SHA-256 pinned in our code**, and stores them in `backend/models/ocr/` (git-ignored). CI runs it, with a cache, before the tests. The deploy runs it before `vercel deploy`. The engine loads every model **by path** and never downloads. In production the app refuses to start if a model file is missing or its hash is wrong (like the secrets, S‑02).

## Decisions
1. **Detection** (`detect.py`; extension and content type are still never trusted):
   - PNG, JPEG and WEBP by magic bytes give **`png`**, **`jpg`** and **`webp`**. GIF, TIFF, HEIC and SVG stay refused.
   - Pillow reads the header only. **Width × height over 20,000,000 pixels is `FILE_IMAGE_TOO_LARGE`** (new rejection code, params `pixels`, `limit`), decided **before decode** (S‑43, T16.1). `Image.MAX_IMAGE_PIXELS` is also set to 20 MP for every other decode path.
   - Then the image is decoded once. A truncated or broken image is `FILE_CORRUPT` (T16.1).
   - A ZIP may contain `png`, `jpg` and `webp` members.
2. **One operation, `ocr`** (version 1):

   | Input | Params | Output |
   |---|---|---|
   | `file`: `RawFile` (`png`, `jpg`, `webp` or `pdf`) | `language`: `ar` or `en`, default `ar` | `text`: TextDocument, **one block per line** |

   - A block is `{"page", "line", "text", "confidence"}`. An image is page 1. Lines keep the engine's reading order on the page (top to bottom).
   - **Images:** the EXIF orientation is applied first, because phone photos are often stored sideways. The pixels never leave the operation.
   - **PDFs:** each page's largest embedded image is read with `pypdf`; nothing is rendered. Its `/Width` and `/Height` are checked against 20 MP **before** it is decoded (`OCR_IMAGE_TOO_LARGE`, `page`). A page with no image gives no lines. Scanned PDFs hold one image per page, so this covers them. A PDF that has a text layer should use `parse_pdf`; the planner and templates choose `ocr` only for `PDF_NEEDS_OCR`-type files.
   - **Arabic:** the PP-OCRv5 mobile detector and Arabic recognizer, with the angle classifier off. Each line is read again by the English recognizer, and the digit runs the Arabic text lacks are added (spike findings 2 and 3). **English:** the PP-OCRv6 English models in the wheel.
   - **Memory:** only the engines the language needs are loaded (spike: 921 MiB with all three, inside Vercel Hobby's fixed 2 GB). They are loaded for each node and not cached between requests (`plan.md` §4: no in-process state). One node runs per worker step, so a cache would rarely be reused anyway.
3. **Limits** (P16.2, T16.4, S‑13):
   - **20 pages per run.** `ocr` refuses a PDF over 20 pages with `OCR_TOO_MANY_PAGES` (`pages`, `limit`); 20 pass and 21 fail. A plan may hold **at most one `ocr` node**, a new validator limit `LIMIT_OCR_NODES` next to `LIMIT_NODES`, so no run can read more than 20 pages. Several photos go in as one PDF. A multi-image `ocr` can come after v1.
   - **Time:** about 5 s per page on a warm Vercel function (spike), so 20 pages take about 100 s. `ocr` stops with `OCR_TIMEOUT` (`seconds`) after 100 s, checked between pages, under the 120 s node limit (#367).
   - **Function duration:** the worker step's `maxDuration` goes from 60 s to **300 s** (`vercel.json`). That is the Hobby maximum with Fluid Compute, so a 100 s node fits one step. The 900 s run limit is unchanged.
4. **No silent loss** (as P14.5, P15.5). Each of these is a warning, so under the default review policy the run stops at `NEEDS_REVIEW`:
   - **`OCR_LOW_CONFIDENCE`**: some lines scored below **0.80** (D6). Params `pages` (the first 20) and `count` (lines). **The review shows the whole page**, not only the low lines, because most wrong words on the two worst stress pages sat in lines scored ≥ 0.80 (`decisions.md` D6, 2026-12-08). Every block carries its `confidence`, so the review UI (P16.4) can mark the low lines on the page.
   - **`OCR_ARABIC_REVIEW`**: Arabic text is always reviewed, whatever its confidence (D6, 2026-12-14): on real pages the Arabic recognizer drops Latin words and numbers inside Arabic lines, and misses Arabic-Indic numbers, at confidence ≥ 0.80. Params `pages` (the first 20 with text) and `count` (pages). Every Arabic run stops at review until the mixed-script fix (D6 option (a)) and an Arabic-Indic number check land after G16. The review shows the page image beside the text (P16.4).
   - **`OCR_PAGES_WITHOUT_TEXT`**: some pages gave no text (`pages`, `count`).
5. **Failures** (operation codes): `OCR_NO_TEXT` (nothing was read on any page), `OCR_TOO_MANY_PAGES`, `OCR_TIMEOUT`, `OCR_IMAGE_TOO_LARGE`, and `OCR_INVALID` (an image inside a PDF that can't be decoded).
6. **`text_lines` on OCR output:** columns `page`, `line`, `text` and `confidence`, with one row per line. Lineage per row is `{file, file_id, page, line}`.
7. **Templates and drafts:** `POST /drafts` accepts `png`, `jpg` and `webp`. A new template, **"Read a scan or photo to CSV"**: `ocr` → `text_lines` → `export_csv`, for an image or a scanned PDF, with the language as its one choice.
8. **Image outputs (S‑43, T16.2):** no operation writes an image in v1. OCR outputs text, and every writer produces CSV, XLSX, JSON or a ZIP of them, so EXIF (GPS included) can't reach an output. A test asserts that no operation has an `ImageArtifact` output and that every writer's format is one of those. If an image output is ever added, that test fails until it strips the metadata.
9. **P16.4 (review UI) is the frontend's.** The backend gives it what it needs: the warning with its `pages` (for Arabic, every page with text), and each line's `page`, `line` and `confidence` in the output.
10. **P16.3 holdout set (done, #387):** the spike's 80 + 80 pages are the set. **T16.3** runs `measure.py` on them before G16, a manual check logged like T14.6, because the pages need Windows fonts to rebuild. CI uses two committed sample pages instead, one Arabic and one English (≤ 150 KB each, made by `stress_holdout.py`), to check the text read and the `NEEDS_REVIEW` path. Before launch, real scans are measured too (D6 condition).

## Contract change (Change Request, `api_contract.md` §9)
Needs both developers and the `contract-change` label. The frontend gets:
- `DetectedType` gains `png`, `jpg` and `webp`.
- `rejection_codes` gains `FILE_IMAGE_TOO_LARGE`.
- `operation_codes` gains `OCR_LOW_CONFIDENCE`, `OCR_ARABIC_REVIEW`, `OCR_PAGES_WITHOUT_TEXT`, `OCR_NO_TEXT`, `OCR_TOO_MANY_PAGES`, `OCR_TIMEOUT`, `OCR_IMAGE_TOO_LARGE` and `OCR_INVALID`.
- `IssueCode` gains `LIMIT_OCR_NODES`.
- A new operation id, `ocr`, and a new template. The frontend translates the titles, the `language` labels (Arabic, English) and the template copy.

No route or schema shape changes beyond the enum values. Two decisions go to `decisions.md`: the worker step's `maxDuration` of 300 s, and one OCR node per plan.

## PR plan (each test-first, each a draft until G13, G14 and G15)
1. This design.
2. CR: the enum values and codes in `error-codes.json`, `OperationCode`, `IssueCode`, and regenerated `openapi.json`. No behaviour change.
3. Detection: PNG, JPEG, WEBP, the 20 MP check before decode, truncated images (adds `pillow`; T16.1, S‑43).
4. Models and engine: `app.ocr.models` (fetch and verify), `app.ocr.engine` (load by path, Arabic digit pass), the production start-up check, and the CI step (adds `rapidocr`, `onnxruntime`).
5. `ocr` for images and PDFs: limits, warnings, failures, `LIMIT_OCR_NODES` (T16.3 CI part, T16.4).
6. `text_lines` columns, drafts, the template, one end-to-end pipeline, `maxDuration` 300 s, and the T16.2 output test.

## Tests
- T16.1: a 20,000,001-pixel PNG header is refused **without decoding** (a spy proves no decode ran), 20,000,000 is accepted, and a truncated JPEG is `FILE_CORRUPT`.
- T16.2: the operation-registry test in decision 8.
- T16.3: CI checks the two sample pages (the text and the `OCR_LOW_CONFIDENCE` → `NEEDS_REVIEW` path, with a fake engine for the low score). The full holdout run is manual and logged.
- T16.4: a 20-page PDF passes and 21 fails, with a fake engine so the test stays fast; a plan with two `ocr` nodes gets `LIMIT_OCR_NODES`; the timeout is reached with a fake clock.
- S‑35: a test patches the network and proves the engine never downloads; the start-up check fails on a wrong hash.
