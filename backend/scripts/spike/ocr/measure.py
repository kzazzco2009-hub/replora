"""D6 spike: run RapidOCR on the holdout set; report CER, WER, seconds and peak memory per language.

uv run python scripts/spike/ocr/measure.py HOLDOUT_DIR
"""

import json
import re
import sys
import time
import tracemalloc
import unicodedata
from pathlib import Path
from statistics import mean

import cv2
import numpy as np
from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

LOW = 0.80


NO_CLS = {"Global.use_cls": False}  # the Chinese-trained angle classifier flips short Arabic crops


def engine(lang: str) -> RapidOCR:
    """English: the bundled PP-OCRv6 small multilingual models. Arabic is not in v6, so it uses
    the PP-OCRv5 mobile detector and Arabic recognizer (downloaded on first use)."""
    if lang == "en":
        return RapidOCR(params=NO_CLS | {"Rec.lang_type": LangRec.EN})
    v5 = {"ocr_version": OCRVersion.PPOCRV5, "model_type": ModelType.MOBILE}
    params = {f"{stage}.{key}": value for stage in ("Det", "Rec") for key, value in v5.items()}
    return RapidOCR(params=params | NO_CLS | {"Rec.lang_type": LangRec.ARABIC})


DIGITS = re.compile(r"[0-9][0-9.\-/:,]*[0-9]|[0-9]")


def with_digits(result, image: np.ndarray, english: RapidOCR) -> list[str]:
    """The Arabic recognizer drops Latin digit runs inside mixed lines; read each crop again
    with the English recognizer and append the digit runs the Arabic text is missing."""
    texts = []
    for box, text in zip(result.boxes, result.txts, strict=True):
        xs, ys = box[:, 0].astype(int), box[:, 1].astype(int)
        crop = image[ys.min() : ys.max(), xs.min() : xs.max()]
        latin = english(crop).txts or ()
        missing = [d for d in DIGITS.findall(" ".join(latin)) if d not in text]
        texts.append(" ".join([text, *missing]))
    return texts


def norm(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).split())


def distance(a: list, b: list) -> int:
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def page_text(result, texts) -> tuple[str, list[float]]:
    """All lines of the page. Reading order is not reconstructed: CER and WER compare
    sorted characters and words, so they measure what was read, not the order."""
    if result.txts is None:
        return "", []
    return norm(" ".join(texts)), [float(s) for s in result.scores]


def read(engines: dict, lang: str, path: Path) -> tuple[str, list[float]]:
    result = engines[lang](str(path))
    if lang == "en" or result.txts is None:
        return page_text(result, result.txts or ())
    return page_text(result, with_digits(result, cv2.imread(str(path)), engines["digits"]))


def measure(folder: Path) -> dict:
    truth = json.loads((folder / "truth.json").read_text("utf-8"))
    # Call-time flags stick to a RapidOCR instance, so the crop reader is its own engine.
    digits = RapidOCR(params=NO_CLS | {"Global.use_det": False, "Rec.lang_type": LangRec.EN})
    engines = {"ar": engine("ar"), "en": engine("en"), "digits": digits}
    stats: dict[str, dict[str, list[float]]] = {}
    for name, page in truth.items():
        lang = page["lang"]
        expected = norm(" ".join(page["lines"]))
        tracemalloc.start()
        start = time.perf_counter()
        got, scores = read(engines, lang, folder / name)
        seconds = time.perf_counter() - start
        peak = tracemalloc.get_traced_memory()[1] / 2**20
        tracemalloc.stop()
        s = stats.setdefault(lang, {"cer": [], "wer": [], "sec": [], "mib": [], "low": []})
        s["cer"].append(distance(sorted(expected), sorted(got)) / len(expected))
        s["wer"].append(
            distance(sorted(expected.split()), sorted(got.split())) / len(expected.split())
        )
        s["sec"].append(seconds)
        s["mib"].append(peak)
        s["low"].append(sum(x < LOW for x in scores) / max(len(scores), 1))
        low = sum(x < LOW for x in scores)
        print(f"{name} cer={s['cer'][-1]:.3f} wer={s['wer'][-1]:.3f} {seconds:.2f}s "
              f"low={low}/{len(scores)} min={min(scores, default=0):.3f}", flush=True)  # fmt: skip
    summary = {lang: {k: round(mean(v), 4) for k, v in s.items()} for lang, s in stats.items()}
    return {lang: summary[lang] | {"max_sec": round(max(s["sec"]), 2)} for lang, s in stats.items()}


if __name__ == "__main__":
    print(json.dumps(measure(Path(sys.argv[1])), indent=1))
