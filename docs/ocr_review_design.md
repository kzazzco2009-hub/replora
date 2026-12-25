# P16.4 design: the OCR review screen, with the page image beside the text

Status: **accepted** by both developers (#518, 2026-12-24). It adds two endpoints to the frozen v1 contract, so PR 1 is a Change Request (`api_contract.md` §9).

Sources: `decisions.md` D6 (2026-12-08: the review shows the whole page, not only the low lines; 2026-12-14: every Arabic page goes to review, with the page image beside the text); `ocr_design.md` decisions 4 and 9; `security.md` S‑43 and S‑61.

## What exists
- A run whose `ocr` step warns (`OCR_LOW_CONFIDENCE`, `OCR_ARABIC_REVIEW`, `OCR_PAGES_WITHOUT_TEXT`) stops at `NEEDS_REVIEW`. The review screen lists each warning with one answer, "continue". Accepting it brings the run back to approval, and the engine reuses the finished `ocr` step.
- The step's text is already stored as an artifact (`run_nodes.outputs`), one block per line: `{"page", "line", "text", "confidence"}`.
- **Gap:** no endpoint returns that text while the run is stopped (only the final outputs have a preview), and none returns a page's image. So today the user is asked to accept a reading they can't see.
- The CSP has `img-src 'self' data: blob:`, so a signed storage URL can't be shown in an `<img>`.

## Decisions
1. **`GET /workspaces/{ws_id}/runs/{run_id}/scan`** returns what the run's `ocr` step read. A plan has at most one `ocr` step (`LIMIT_OCR_NODES`), so the path needs no node id.

   ```json
   {"language": "ar", "low_confidence": 0.8,
    "pages": [{"page": 1, "lines": [{"line": 1, "text": "…", "confidence": 0.97}]}]}
   ```

   At most 20 pages. A page without text has empty `lines`. `404` when the run has no finished `ocr` step, or its artifact is past its retention.
2. **`GET /workspaces/{ws_id}/runs/{run_id}/scan/pages/{page}/image`** returns the page as the OCR engine saw it (upright; for a PDF, the page's largest image), as a **JPEG**, its longer side at most 2,000 px.
   - Served by the API, so it is same-origin and the CSP stays as it is.
   - Re-encoded from the pixels, with the image's `info` emptied, so neither EXIF (GPS included) nor a photo's comment can pass through (S‑43): Pillow writes the comment back on its own. The 20 MP check runs before decode, as in the `ocr` step.
   - `Cache-Control: private, no-store`; `nosniff` as everywhere.
   - `404` when the page has no image, or the user deleted the file. The text still shows, and the screen says that the image is gone.
3. **Permissions:** the same as reading the run's outputs, scoped to the workspace, with authz matrix rows for both routes.
4. **The screen** (inside the existing review page, above the questions):
   - One page at a time, with previous and next, and "Page 2 of 5". It opens on the first page a warning names.
   - Image and text side by side from 1024 px; the image above the text on a phone. The image can be enlarged.
   - Every line is shown. A line below 0.80 has an icon and the words "low confidence", never colour alone. The text's direction follows each line (`dir="auto"`).
   - The existing questions and their "continue" answer stay below.
5. **Not in v1: correcting the text on the screen.** The answer is "continue" or cancel. Corrections would change the data after the plan was approved, so they need their own lineage design. A user who finds errors fixes them in the CSV, or uploads a better scan.

## Size
The JPEG is made per request and not stored. Measured on a 20 MP photo: 0.4 s and 153 MB at the peak (0.75 s as PNG); an A4 page at 200 dpi is a fifth of that size. The page loads one image at a time.

## Contract change
Two new endpoints and three new schemas (`Scan`, `ScanPage`, `ScanLine`). Nothing existing changes. No new error code.

## PRs, each test-first
1. **CR:** route stubs, `openapi.json`, `schema.d.ts` (label `contract-change`).
2. **Backend:** both endpoints. Tests: the text of a stopped Arabic run; low lines keep their confidence; the image of a photo with an EXIF rotation is upright and has no EXIF; a scanned PDF's page 2; a page without an image, a deleted file and another workspace's run give 404; an oversized page image is refused before decode.
3. **Frontend:** the screen, EN and AR, with keyboard and axe checks, and a browser test with the committed Arabic sample page.

Then P16.4, S‑43 and G16 can close.

## Answers from the owner (#518, 2026-12-24)
1. "Continue or cancel" is enough for v1.
2. One page at a time.
3. The mark on a weak line: "Low confidence" / «ثقة منخفضة».
