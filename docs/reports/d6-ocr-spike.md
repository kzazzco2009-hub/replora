# D6 spike: in-process OCR (RapidOCR) — local results

**Date:** 2026-12-06. **Branch:** `spike/d6-rapidocr` (not merged). **Proposal:** `docs/ocr_d6_decision.md` (#331), option C.
**Status:** steps 1–4 done: wheels, holdout, local measurement, and a Vercel staging function (2026-12-06). Real scanned samples are still to measure.

## Result
Option C **passes the proposed P16.3 thresholds** on a synthetic holdout set, after two Arabic fixes found during the spike.

| 80 pages, 200 dpi, degraded like scans | CER (mean) | Worst page | WER | Seconds per page (mean / max) |
|---|---|---|---|---|
| English, 40 pages (≤ 3% proposed) | **0.07%** | 0.8% | 0.7% | 2.3 / 2.6 |
| Arabic, 40 pages (≤ 8% proposed) | **4.2%** | 6.2% | 22.6% | 3.3 / 4.2 |

- Per font (8 pages each), Arabic mean CER: Arial 4.1%, Segoe UI 3.4%, Tahoma 4.9%, Times 4.1%, Traditional Arabic 4.4%. English: 0.0–0.1% for every font.
- Peak memory of the process (all three engines loaded, both languages): **707 MiB** (Windows working set).
- Lines below 0.80 confidence: 1.5% of Arabic lines, 0% of English lines.
- CPU: one Windows laptop (onnxruntime defaults). On Vercel the same pages take 4–5 s; see section 5.

Arabic WER is high next to its CER because the recognizer often **joins words** ("رقمالهاتف", "الإجماليالمستحق") and drops colons. Values that matter most (amounts, quantities, item names) were read correctly in the pages checked by hand. A field-level metric (whole value right or wrong) suits P16.4 better than WER; see "Next".

## 1. Python 3.14 wheels (the stop condition)
Every package has a cp314 (or abi3 / pure) wheel for **Linux x86-64**, checked on PyPI: `onnxruntime` 1.32.0, `numpy` 2.5.5, `opencv-python-headless` 5.1.0.95 (abi3), `shapely` 2.2.0, `pyclipper` 1.4.0, `python-bidi` 0.6.12, `rapidocr` 3.10.0 (pure). Installed and run on CPython 3.14.10 (Windows).

## 2. Holdout set (synthetic, a proxy)
`backend/scripts/spike/ocr/make_holdout.py`: invoice-like A4 pages (a title, six key-value lines, a 4–8 row table, a total) in five Windows fonts per language, at 200 dpi, then degraded: ±1.5° rotation, blur, noise, JPEG quality 60–85. The ground truth is the text in logical order. Arabic is shaped with `arabic-reshaper` and `python-bidi`, because this Pillow has no raqm. A page was checked by eye: letters joined, right to left, table columns right to left.

**Limit:** rendered fonts are cleaner than real scans (no stamps, handwriting, folds, low-contrast photocopies or phone photos). The thresholds can't be final on this set; see "Next".

## 3. Findings (each root cause proven on its own)
1. **PP-OCRv6 has no Arabic.** The v6 multilingual models (bundled in the `rapidocr` wheel) cover Latin, Chinese and Japanese. Arabic uses `arabic_PP-OCRv5_rec_mobile` (7.7 MB) with the v5 mobile detector (4.6 MB). English uses the bundled v6 small models.
2. **The angle classifier breaks short Arabic text.** With `use_cls` on (the default), every short Arabic crop was misread ("د ي" for إشعار دائن, "ال" for الصنف, "جون" for شحن). With it off, the same crops read at 0.91–0.99. Its model is Chinese-trained; our inputs are upright pages. **Fix:** `Global.use_cls = False`. First run: Arabic CER 25%.
3. **The Arabic recognizer drops Latin digits in mixed lines.** The crop "رقم الهاتف: 01098962001" returned `فتاهلامقر` (raw, before bidi), while the English recognizer read the same crop as `01098962001` (0.95). **Fix:** read each Arabic line again with the English recognizer and add the digit runs the Arabic text lacks. That costs about 1 s per Arabic page. With fixes 2 and 3: CER about 4–5%.
4. **RapidOCR keeps call-time flags.** `engine(img, use_det=False)` writes `use_det` onto the instance (`update_params`), so later calls skip detection. **Fix:** a separate engine per role, set up once.
5. **Models download on first use.** The Arabic models are fetched into `site-packages` at the first call. On Vercel that would be a network call from an operation (S‑35) into a read-only filesystem. **Fix:** fetch them at build time and load them by path.
6. **Arabic needs the `rtl` extra** (`rapidocr[rtl]`, i.e. `python-bidi` < 1.0), or recognition raises at load time.

## 4. Size
New packages installed (Windows wheels): about **285 MB**. The largest are opencv 126 MB, onnxruntime 48 MB, rapidocr with its models 43 MB, numpy 42 MB and Pillow 15 MB. With today's 36 MB bundle that's about 320 MB, under the 500 MB Python limit. Possible trims, if needed: drop the unused classifier and the v6 recognizer, which isn't used once a page is known to be Arabic.

## 5. On Vercel (staging preview, fra1, Python 3.14)
`app/api/ocr_spike.py` (spike branch only): `POST /api/internal/ocr-spike?page=…` OCRs a page bundled with the deployment and reports OCR seconds and peak memory (`ru_maxrss`). The two Arabic models (12 MB) and four test pages sat in an untracked `spike_ocr/` folder, uploaded by `vercel deploy --environment preview` and never committed. The route ran only on a preview behind Vercel deployment protection (an unauthenticated request got 302 to the login), reached with `vercel curl`.

| Request | OCR seconds | Peak memory |
|---|---|---|
| English, cold (first call to the process; 12.7 s round trip with start-up) | 4.41 | 824 MiB |
| English, warm | 4.01 | 921 MiB |
| Arabic, warm (three calls) | 4.15–5.04 | 921 MiB |

- **It runs on Vercel's Linux with the cp314 wheels**, and the Arabic text matches the local run ("رقم الفاتورة 76211").
- **Time:** 4–5 s per page, within ≤ 10 s. That's slower than the laptop (2.3–3.3 s), which fits a smaller CPU share. A 20-page run is about 100 s, and one page per worker step stays far inside the 60 s `maxDuration`.
- **Memory:** 921 MiB at peak with all three engines loaded (Arabic, English, English digits) plus the app. That's within ≤ 1 GB, but with about 10% headroom. For the product: load only the engines a page needs, and treat a page that kills its worker as `RUN_CRASHED` (#333).
- **Bundle:** `vercel inspect` shows `λ fastapi (53.41MB)`, against 36.01 MB at P8.8.
## Stress set (2026-12-08)
Real scanned pages were not available. **Developer A accepted this run in place of them** ("you run the tests with the same steps and if accepted 100% consider it tested from me"). It is still synthetic: real stamps, folds, handwriting and odd layouts are not covered.

`scripts/spike/ocr/stress_holdout.py` makes **80 new pages** (another seed, so none of the pages above) with the same generator, degraded like phone photos and photocopies: skew up to ±4°, a perspective tilt, a smooth shadow across the page (25–45% darker on one side), grey paper and grey ink (contrast cut to about 30–230), blur 0.5–1.5, stronger noise, JPEG quality 45–75. Two pages were checked by eye.

| 80 pages, measured with `measure.py`, same laptop | CER (mean) | WER | Seconds per page (mean / max) | Peak memory |
|---|---|---|---|---|
| English, 40 pages (≤ 3%) | **0.08%** | 1.1% | 5.4 / 9.1 | 155 MiB |
| Arabic, 40 pages (≤ 8%) | **4.14%** | 20.5% | **4.6 / 6.0** | 155 MiB |

- **All thresholds pass** (CER ≤ 3% / 8%, ≤ 10 s, ≤ 1 GB).
- Arabic time: the first run of all 80 pages gave 11.0 s mean, while the laptop was busy (the same English pages went from 5–7 s to 2.5–3 s as it freed up). The 40 Arabic pages run again alone: 4.6 s mean, 6.0 s max, same CER (OCR is deterministic).
- **Worst Arabic pages:** 14.2% and 10.2% CER (two pages above 8%); the next is 7.8%. The threshold is on the mean, but P16.4 should flag low-confidence pages for review rather than trust them.
- **Does the confidence rule catch them?** (`measure.py` now prints each page's lines below 0.80 and its lowest score; Arabic pages run again 2026-12-08.) **Yes, at page level:** `ar_14` has 2 of 38 lines below 0.80 (min 0.754), `ar_19` 1 of 32 (min 0.737), so both go to review under "a line below 0.80 goes to review". **Not at line level:** most of their wrong words are in lines scored ≥ 0.80, so P16.4 must show the whole flagged page, not only the low lines. Cost: 17 of the 40 Arabic stress pages have at least one low line (0 of 40 English in the first run), so on phone-photo quality about 4 Arabic pages in 10 go to review.

## Next
1. **Thresholds final (2026-12-08, both owners, `decisions.md`)**, on one condition: before the first public launch, run `measure.py` on at least 20 Arabic and 20 English real pages (our own phone photos or consenting beta users). Real Arabic CER above 8% reopens the threshold or the engine.
2. P16.4: review shows the whole page when any of its lines is below 0.80.

## Reproduce
```
cd backend
uv run --with arabic-reshaper --with python-bidi python scripts/spike/ocr/make_holdout.py OUT 40
uv run python scripts/spike/ocr/measure.py OUT
```
