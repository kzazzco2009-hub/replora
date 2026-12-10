"""RapidOCR set up as the D6 spike found it works (reports/d6-ocr-spike.md, findings 1–5).

- The angle classifier is off: it is trained on Chinese and flips short Arabic crops.
- Arabic uses the PP-OCRv5 mobile detector and Arabic recognizer, loaded by path (`models`);
  English uses the PP-OCRv6 models inside the wheel. Nothing is downloaded (S-35).
- The Arabic recognizer drops Latin digit runs in mixed lines, so each Arabic line is read again
  by the English recognizer and the digit runs it lacks are appended.
- Call-time flags stick to a RapidOCR instance, so each role has its own engine.
- Engines are built for each call, not cached between requests (`plan.md` §4).
"""

import re
from dataclasses import dataclass
from typing import Literal

import numpy as np
from PIL import Image
from rapidocr import LangRec, RapidOCR
from rapidocr.utils.process_img import ResizeImgError

from app.ocr.models import FOLDER

LOW_CONFIDENCE = 0.80
"""D6: a line below this goes to review."""
NO_CLS = {"Global.use_cls": False, "Rec.rec_batch_num": 1}
"""No angle classifier (D6 finding 1), and one line per recognition batch (S-13): a batch is padded
to its widest line, so thin page-wide lines took 2.1 GB in batches of 6 and 358 MB one by one."""
DIGITS = re.compile(r"[0-9][0-9.\-/:,]*[0-9]|[0-9]")

Language = Literal["ar", "en"]


@dataclass(frozen=True)
class Line:
    text: str
    confidence: float


def _arabic() -> RapidOCR:
    return RapidOCR(params=NO_CLS | {
        "Det.model_path": str(FOLDER / "ch_PP-OCRv5_det_mobile.onnx"),
        "Rec.model_path": str(FOLDER / "arabic_PP-OCRv5_rec_mobile.onnx"),
        "Rec.lang_type": LangRec.ARABIC,
    })  # fmt: skip


def _english(detect: bool = True) -> RapidOCR:
    return RapidOCR(params=NO_CLS | {"Global.use_det": detect, "Rec.lang_type": LangRec.EN})


def read(image: Image.Image, language: Language) -> list[Line]:
    """The page's lines in the engine's reading order, each with its confidence (0–1)."""
    pixels = np.asarray(image.convert("RGB"))[:, :, ::-1].copy()  # RapidOCR expects BGR
    result = (_arabic() if language == "ar" else _english())(pixels)
    if result.txts is None:
        return []
    texts = list(result.txts)
    if language == "ar":
        texts = _with_digits(pixels, result.boxes, texts, _english(detect=False))
    return [Line(text, float(score)) for text, score in zip(texts, result.scores, strict=True)]


def _with_digits(pixels: np.ndarray, boxes, texts: list[str], digits: RapidOCR) -> list[str]:
    out = []
    for box, text in zip(boxes, texts, strict=True):
        xs, ys = box[:, 0].astype(int), box[:, 1].astype(int)
        try:
            latin = " ".join(digits(pixels[ys.min() : ys.max(), xs.min() : xs.max()]).txts or ())
        except ResizeImgError:  # too thin and wide to re-read: keep the Arabic text as it is
            latin = ""
        out.append(" ".join([text, *(d for d in DIGITS.findall(latin) if d not in text)]))
    return out
