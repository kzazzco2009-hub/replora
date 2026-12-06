"""D6 spike only (branch `spike/d6-rapidocr`, never merged): OCR one bundled page in the function.

`POST /api/internal/ocr-spike?page=ar_00.jpg` OCRs a page from `spike_ocr/` (untracked, uploaded
by `vercel deploy`) and reports load and OCR seconds, peak memory and the lines. It runs only on a
preview behind Vercel deployment protection, reached with `vercel curl`, and that deployment is
removed after the measurement.
"""

import re
import time
from functools import cache
from pathlib import Path

import cv2
from fastapi import APIRouter
from rapidocr import LangRec, RapidOCR

router = APIRouter(prefix="/api/internal", tags=["internal"], include_in_schema=False)
FOLDER = Path(__file__).resolve().parents[2] / "spike_ocr"
NO_CLS = {"Global.use_cls": False}
DIGITS = re.compile(r"[0-9][0-9.\-/:,]*[0-9]|[0-9]")
_calls = [0]


@cache
def engines() -> dict[str, RapidOCR]:
    arabic = {"Det.model_path": str(FOLDER / "ch_PP-OCRv5_det_mobile.onnx"),
              "Rec.model_path": str(FOLDER / "arabic_PP-OCRv5_rec_mobile.onnx"),
              "Rec.lang_type": LangRec.ARABIC}  # fmt: skip
    return {
        "ar": RapidOCR(params=NO_CLS | arabic),
        "en": RapidOCR(params=NO_CLS | {"Rec.lang_type": LangRec.EN}),
        "digits": RapidOCR(params=NO_CLS | {"Global.use_det": False, "Rec.lang_type": LangRec.EN}),
    }


def peak_mib() -> float | None:
    try:
        import resource
    except ImportError:  # Windows, local runs only
        return None
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)


def lines(page: Path) -> list[str]:
    ocr = engines()
    result = ocr["ar" if page.name.startswith("ar") else "en"](str(page))
    if not page.name.startswith("ar") or result.txts is None:
        return list(result.txts or ())
    image = cv2.imread(str(page))
    out = []
    for box, text in zip(result.boxes, result.txts, strict=True):
        xs, ys = box[:, 0].astype(int), box[:, 1].astype(int)
        latin = " ".join(ocr["digits"](image[ys.min() : ys.max(), xs.min() : xs.max()]).txts or ())
        out.append(" ".join([text, *[d for d in DIGITS.findall(latin) if d not in text]]))
    return out


@router.post("/ocr-spike")
def ocr_spike(page: str) -> dict:
    _calls[0] += 1
    start = time.perf_counter()
    engines()
    loaded = time.perf_counter()
    found = lines(FOLDER / Path(page).name)
    done = time.perf_counter()
    seconds = {"load_seconds": round(loaded - start, 2), "ocr_seconds": round(done - loaded, 2)}
    return {"cold": _calls[0] == 1, **seconds, "peak_mib": peak_mib(), "lines": found}
