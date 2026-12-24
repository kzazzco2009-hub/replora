"""The PDF adapter (P15.1, S-41): the text of each page, read with `pypdf`.

Nothing in the file is run: JavaScript, actions, forms and attachments are never touched, only
the page text. At most `MAX_PAGES` pages (checked before reading) and `MAX_SECONDS` of reading
(checked between pages). A page without text is probably scanned; if no page has text the PDF
needs OCR (Phase 16). A page whose text is garbled counts as a page without text: an old font
without a character map (often Arabic) gives Latin Extended letters instead of its glyphs.
Arabic text is flagged for review, since PDFs store glyphs in visual order.
"""

import io
import re
import time
from collections.abc import Callable
from typing import Any

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.detect import unlocked
from app.ops.document import Document

MAX_PAGES = 100
MAX_SECONDS = 60
LISTED = 20
ARABIC = re.compile("[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
GARBLED_SHARE = 0.5
"""Of a page's letters, the share in U+0100\u2013U+02FF above which the text is garbled. Measured on
real PDFs: garbled pages 0.68\u20130.96; Arabic, English and mixed pages 0.0; Polish about 0.1."""


Clock = Callable[[], float]


def parse_pdf(
    data: bytes, source: dict[str, Any], clock: Clock = time.monotonic
) -> tuple[Document, list[Issue]]:
    from pypdf import PdfReader  # loads only for a PDF (NFR-13)

    began = clock()
    try:
        reader = PdfReader(io.BytesIO(data))
        if not unlocked(reader):
            raise OperationError("PDF_INVALID")
        pages = len(reader.pages)
        if pages > MAX_PAGES:
            raise OperationError("PDF_TOO_MANY_PAGES", pages=pages, limit=MAX_PAGES)
        blocks, empty = [], []
        for number, page in enumerate(reader.pages, 1):
            if clock() - began > MAX_SECONDS:
                raise OperationError("PDF_TIMEOUT", seconds=MAX_SECONDS)
            text = page.extract_text().strip()
            if text and not _garbled(text):
                blocks.append({"page": number, "text": text})
            else:
                empty.append(number)
    except OperationError:
        raise
    except Exception as error:  # pypdf raises more than PyPdfError on damaged input
        raise OperationError("PDF_INVALID") from error
    if not blocks:
        raise OperationError("PDF_NEEDS_OCR")
    return Document(blocks, source=source), _warnings(blocks, empty)


def _garbled(text: str) -> bool:
    letters = [c for c in text if c.isalpha()]
    extended = sum("Ā" <= c <= "˿" for c in letters)
    return bool(letters) and extended / len(letters) > GARBLED_SHARE


def _warnings(blocks: list[dict], empty: list[int]) -> list[Issue]:
    warnings = []
    if empty:
        warnings.append(Issue(code="PDF_PAGES_WITHOUT_TEXT", path="file",
                              params={"pages": empty[:LISTED], "count": len(empty)}))  # fmt: skip
    arabic = [block["page"] for block in blocks if ARABIC.search(block["text"])]
    if arabic:
        warnings.append(Issue(code="PDF_TEXT_ORDER_UNCERTAIN", path="file",
                              params={"pages": arabic[:LISTED]}))  # fmt: skip
    return warnings
