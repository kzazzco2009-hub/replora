# D6: OCR engine for Phase 16 (decision proposal)

**Status:** **decided 2026-12-06 by both owners** (`decisions.md`, D6): option C, behind the spike. The local spike passed (`reports/d6-ocr-spike.md`, branch `spike/d6-rapidocr`); a staging function and real scans are still to measure. Nothing is built in the product yet.

Sources: `plan.md` §1 risk 5 and D6, P16.2 (OCR, ≤ 20 pages per run, Arabic and English), P16.3 (holdout set with thresholds agreed by both owners), P16.4 (review UI for low-confidence fields); `testing.md` T16.3, T16.4; `security.md` S‑35 (no network from operations), S‑43, S‑72 (data minimization, consent); `decisions.md` 2026-12-04 (no third-party AI on user data in production) and D14 (Egypt PDPL, GDPR-ready); the P8.8 spike (Vercel functions, `fra1`).

## What OCR has to do
- Read **printed Arabic and English**: scanned PDFs (Phase 15 now answers `PDF_NEEDS_OCR`) and JPG, PNG, WEBP images (P16.1). Handwriting is out of scope for v1.
- At most **20 pages per run** (T16.4), inside the existing run limits: 120 s per node, 900 s per run, one node per worker step on a Vercel function (`maxDuration` 60 s today).
- Report a **confidence per line**; low confidence makes the run `NEEDS_REVIEW` (P15.5, P16.4).
- Keep the product's privacy line: **user file contents don't leave our infrastructure** without an explicit, recorded consent (S‑72; the AI planner is off in production for this reason).

## Options

### A. Container worker with Tesseract (the plan's first option)
- **Privacy:** good, the data stays on a host we run.
- **Arabic quality:** weak. Stock Tesseract 5 had a CER of 33% and a WER of 64% on printed Arabic book pages in a 2026 study, and it scored poorly on KITAB-Bench line recognition (2025). It is fine for clean English.
- **Cost and operations:** a second platform (Fly.io, Render or Railway), a queue between Vercel and the container, its own deploys, secrets, monitoring and scaling. D9 already ranks "container worker" last.
- **Verdict:** the most operations work for the weakest Arabic. Not recommended.

### B. Cloud OCR API (Azure AI Document Intelligence Read, or Google Cloud Vision `DOCUMENT_TEXT_DETECTION`)
- **Arabic quality:** strong for printed Arabic. Azure Read and Google Vision both list Arabic as supported; neither does Arabic handwriting.
- **Cost:** about **$1.50 per 1,000 pages** at our volume, with a free tier (Google: the first 1,000 units a month; Azure: 500 pages a month). Mistral OCR is $4 per 1,000 pages and is not needed.
- **Privacy:** the page images go to a third party. That needs:
  - a **per-run consent**, recorded in the audit log like the AI sample consent (S‑72), plus copy and a UI step;
  - an **EU region** (Azure processes in the resource's region; we run in `fra1`);
  - a review of the provider's DPA under D14 (Egypt PDPL, GDPR), including **whether inputs are retained or used for training**, which still has to be confirmed for each provider;
  - an exception to S‑35 (no network from operations), as the planner has.
- **Operations:** one HTTPS call per page, a new secret, and a cost alert (P19.5).
- **Verdict:** the best accuracy, but it reopens the privacy question we closed on 2026-12-04, and every OCR run asks the user for consent.

### C. In-process OCR on Vercel: RapidOCR with the PP-OCRv5 models on ONNX Runtime
- **Privacy:** the data never leaves our infrastructure, so no consent step is needed and no new vendor. It fits the current posture.
- **Arabic quality:** **unknown until measured.** PaddleOCR ships a dedicated `arabic_PP-OCRv5_mobile_rec` recognizer (about 8 MB), but no published Arabic accuracy figure was found. English PP-OCRv5 recognition is reported at about 85% line accuracy on PaddleOCR's own set. Our holdout set (P16.3) decides.
- **Fit on Vercel:** pip wheels only, no system binaries (`onnxruntime`, `opencv-python-headless`, `numpy`, about 10–20 MB of models). Python functions may now be **500 MB** uncompressed (our bundle is 36 MB), with up to 2 GB of memory on Hobby. One page per worker step keeps each step well inside 60 s.
- **Risks the spike must clear:**
  1. **Python 3.14 wheels.** `onnxruntime` 1.26.0 publishes cp314 wheels for some platforms, but Linux x86-64 for 3.14 was not confirmed. `rapidocr` on 3.14 has a reported packaging problem: the bundled model files are rejected by the stricter installer, so the models may have to be stored separately.
  2. Accuracy on our holdout set, Arabic especially.
  3. CPU time and peak memory per page on a real Vercel function, including a cold start with the models loaded.
  4. Pages that mix Arabic and English: the Arabic recognizer's character set has to cover Latin letters and digits, or each line runs through both recognizers.
- **Cost:** no per-page fee; Vercel CPU time only.
- **Verdict:** the best fit for privacy and operations, if the spike passes.

### D. No OCR in v1
Images are accepted as files, but text extraction answers "needs OCR". Scanned PDFs already do (`PDF_NEEDS_OCR`). P16.2–P16.4 move after launch. This is the fallback if neither C nor B is acceptable.

## Recommendation
1. **Choose C, behind a short spike**, run like P8.8: it is the only option that keeps user data inside our infrastructure without a consent step, and it adds no platform.
2. **Fallback B (Azure Read, EU region, opt-in per run)** only if C misses the agreed thresholds. It is then offered as an explicit "better accuracy, sends the pages to Microsoft" choice, and it needs its own privacy decision row.
3. **Reject A.** It has the weakest Arabic and the most operations work.
4. **D** stays the answer if both C and B fail, or if the owners don't want OCR in v1.

## The spike (C), about 1–2 days, on a branch, not merged
1. Install `rapidocr` and `onnxruntime` with `uv add` on Python 3.14. If there are no 3.14 wheels for Linux x86-64, stop here: report that C waits for upstream, then decide between B and D.
2. Build the **holdout set** (P16.3): 40 printed Arabic and 40 printed English pages (invoices, receipts, tables, forms, one or two pages that mix both languages), scanned at 200–300 dpi, each with a ground-truth transcript. Only material we may use: our own samples or public-domain documents.
3. Measure locally: character error rate (CER) and word error rate (WER) per language, seconds per page, peak RSS.
4. Deploy to the staging preview (as in P8.8) and measure a cold page and warm pages through `/api/internal/worker/step`, plus the bundle size from `vercel inspect`.
5. Report in `docs/reports/` and on #1. Both owners then fix the thresholds and close D6.

## Thresholds to agree (proposal for P16.3)
| Measure | Proposal |
|---|---|
| English printed, CER | ≤ 3% |
| Arabic printed, CER | ≤ 8% |
| A line below 0.80 confidence | the run becomes `NEEDS_REVIEW` with that line flagged (P16.4) |
| Time per page on a warm function | ≤ 10 s, so 20 pages fit the 900 s run limit with room |
| Peak memory per page | ≤ 1 GB (half of the Hobby limit) |

## Contract impact (Phase 16, whichever option)
- `rejection_codes` and detection gain JPG, PNG and WEBP (P16.1, S‑43).
- `operation_codes` gain the OCR outcomes: for example `OCR_LOW_CONFIDENCE` (a warning, with the line and page), `OCR_TOO_MANY_PAGES` (over 20), `OCR_TIMEOUT`. The names are fixed in the Phase 16 design.
- **B only:** a consent field on run creation (as with the AI sample consent), its audit event, and the UI step. This is a larger CR for both tracks.

## What to decide now
1. C first, behind the spike? (Recommended.)
2. If C fails: B (Azure, opt-in per run) or D (no OCR in v1)?
3. Should the spike run **before** G15, to unblock Phase 16 early (backend only, not merged), or after?

## References
- Vercel: [Python bundle limit raised to 500 MB](https://vercel.com/changelog/python-vercel-functions-bundle-size-limit-increased-to-500mb), [function limits](https://vercel.com/docs/functions/limitations).
- Tesseract on Arabic: [Arabic manuscript OCR cross-dataset study (2026)](https://arxiv.org/pdf/2608.22366), [KITAB-Bench (2025)](https://arxiv.org/abs/2502.14949v1).
- PaddleOCR / RapidOCR: [PP-OCRv5 multilingual recognition](https://paddlepaddle.github.io/PaddleOCR/main/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html), [PP-OCR ONNX models](https://huggingface.co/monkt/paddleocr-onnx), [RapidOCR](https://raw.githubusercontent.com/RapidAI/RapidOCR/main/README.md), [rapidocr on Python 3.14 (AUR)](https://aur.archlinux.org/packages/python-rapidocr?O=0), [onnxruntime on PyPI](https://pypi.org/project/onnxruntime).
- Azure: [Read model](https://learn.microsoft.com/azure/ai-services/document-intelligence/concept-read), [OCR language support](https://docs.azure.cn/en-us/ai-services/computer-vision/overview-ocr), [pricing](https://azure.microsoft.com/pricing/details/document-intelligence/), [data privacy](https://learn.microsoft.com/legal/cognitive-services/document-intelligence/data-privacy-security).
- Google: [Vision OCR languages](https://docs.cloud.google.com/vision/docs/languages), [Vision pricing](https://cloud.google.com/vision/pricing?hl=hu).
- AWS Textract lists Arabic too ([supported languages](https://docs.aws.amazon.com/textract/latest/dg/supported-languages.md)); it is not compared further, since we run in the EU on Vercel and Azure and Google cover the need.
- Mistral: [OCR pricing](https://mistral.ai/pricing/api/).
