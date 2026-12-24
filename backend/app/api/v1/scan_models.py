"""Response bodies for the review of a scan (docs/ocr_review_design.md)."""

from pydantic import Field

from app.api.models import ApiModel
from app.ocr.lines import Language


class ScanLine(ApiModel):
    line: int = Field(ge=1)
    text: str
    confidence: float = Field(ge=0, le=1)


class ScanPage(ApiModel):
    """One page in the engine's reading order; a page without text has no lines."""

    page: int = Field(ge=1)
    lines: list[ScanLine]


class Scan(ApiModel):
    """What a run's `ocr` step read."""

    language: Language
    low_confidence: float = Field(description="A line below this needs a careful look")
    pages: list[ScanPage]
