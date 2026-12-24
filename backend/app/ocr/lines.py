"""What OCR gives back, without the OCR stack: `engine` loads RapidOCR, OpenCV and onnxruntime,
which only an `ocr` step may import (NFR-13)."""

from dataclasses import dataclass
from typing import Literal

LOW_CONFIDENCE = 0.80
"""D6: a line below this goes to review."""

Language = Literal["ar", "en"]


@dataclass(frozen=True)
class Line:
    text: str
    confidence: float
