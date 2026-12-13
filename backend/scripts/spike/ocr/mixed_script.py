"""D6 option (a) prototype: keep the Latin words inside Arabic lines.

The Arabic recognizer drops Latin text in a mixed line (tags, English words and the numbers next
to them), and an English re-read of the whole line recovers little. Here each Arabic line is cut
into word pieces at its blank columns, and each piece is read by the English recognizer alone.
A piece whose English reading is confident and wholly Latin letters, digits or symbols is kept;
those pieces replace today's digit runs (engine._with_digits). Reading order is not rebuilt:
the Latin words are appended to the line, as the digits are today.

Run from the Phase 16 tree's backend/ (it imports app.ocr.engine):
    uv run python <this> HOLDOUT_DIR [MIN_CONFIDENCE]
HOLDOUT_DIR holds truth.json as made by make_holdout.py; prints the same metric as measure.py.

Results (2026-12-13, Phase 16 tree 936257fa): 6 real Arabic pages (born-digital report, text-layer
truth) CER 27.0% -> 16.2%; English terms inside a 16-page real Arabic manual found 91/615 ->
533/615 (14.8% -> 86.7%), stray tokens 118 -> 84; stress set (40 AR) 3.97% -> 3.70%; synthetic
letters (20 AR) 12.28% -> 12.31%. Word gap threshold measured on a real line (0.20 x height).
"""

import json
import re
import sys
from pathlib import Path
from statistics import mean

import app.ocr.engine as engine
import cv2
import measure as m  # the spike's metric: norm and distance
import numpy as np
from PIL import Image

LATIN = re.compile(r"[A-Za-z0-9][A-Za-z0-9.\-/:,%()+&']*")
MIN_CONFIDENCE = float(sys.argv[2]) if len(sys.argv) > 2 else 0.90


def pieces(crop: np.ndarray) -> list[np.ndarray]:
    """The crop cut at blank column runs at least 0.20 x the line height wide.

    Measured on a real page: word gaps are 0.20-0.25 x, gaps inside an Arabic word under 0.18 x.
    """
    grey = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    ink = cv2.threshold(grey, 0, 1, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1].sum(axis=0) > 0
    gap, start, out, blank = max(4, int(crop.shape[0] * 0.20)), None, [], 0
    for x, has_ink in enumerate([*ink, False] + [False] * gap):
        if has_ink:
            start, blank = (x if start is None else start), 0
        elif start is not None:
            blank += 1
            if blank >= gap:
                out.append(crop[:, max(0, start - 2) : x - blank + 3])
                start, blank = None, 0
    return out


def latin_words(pixels: np.ndarray, box, reader) -> list[str]:
    xs, ys = box[:, 0].astype(int), box[:, 1].astype(int)
    crop = pixels[max(0, ys.min()) : ys.max(), max(0, xs.min()) : xs.max()]
    words = []
    for piece in pieces(crop):
        if piece.shape[1] < 6:
            continue
        try:
            result = reader(piece)
        except engine.ResizeImgError:
            continue
        for text, score in zip(result.txts or (), result.scores or (), strict=True):
            text = text.strip()
            if score >= MIN_CONFIDENCE and text and all(LATIN.fullmatch(w) for w in text.split()):
                words.append(text)
    return words


def with_latin(pixels, boxes, texts, reader) -> list[str]:
    out = []
    for box, text in zip(boxes, texts, strict=True):
        missing = [w for w in latin_words(pixels, box, reader) if w not in text]
        out.append(" ".join([text, *missing]))
    return out


def main(folder: Path) -> None:
    truth = json.loads((folder / "truth.json").read_text("utf-8"))
    for label, patch in (("now", None), ("latin", with_latin)):
        if patch:
            engine._with_digits = patch
        cer = []
        for name, page in truth.items():
            if page["lang"] != "ar":
                continue
            expected = m.norm(" ".join(page["lines"]))
            got = m.norm(" ".join(x.text for x in engine.read(Image.open(folder / name), "ar")))
            cer.append(m.distance(sorted(expected), sorted(got)) / len(expected))
        print(f"RESULT {label}: {len(cer)} Arabic pages, CER {mean(cer):.4f}, max {max(cer):.4f}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
