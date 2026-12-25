"""The `ocr` operation (P16.2, ocr_design.md decisions 2–5): an image or a scanned PDF to text.

One block per line: `{"page", "line", "text", "confidence"}`; an image is page 1. A photo is
turned upright from its EXIF orientation first. A PDF is never rendered: each page's largest
embedded image is read, and its stated size is checked against 20 MP before it is decoded
(S-43). At most `MAX_PAGES` pages (checked before reading) and `MAX_SECONDS` (checked between
pages, under the 120 s node limit, S-13). A line below 0.80 confidence, a page that gave no text,
or any Arabic text (D6, 2026-12-14: Arabic lines lose Latin words and numbers at high confidence)
is a warning, so the run stops for review (D6: the review shows the whole page).
"""

import io
import time
from collections.abc import Callable, Iterator
from typing import Any

from PIL import Image, ImageOps

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.files.detect import MAX_PIXELS
from app.ocr.lines import LOW_CONFIDENCE, Language, Line
from app.ops.document import Document

MAX_PAGES = 20
MAX_SECONDS = 100
LISTED = 20

Reader = Callable[[Image.Image, Language], list[Line]]
Clock = Callable[[], float]


def engine_read(image: Image.Image, language: Language) -> list[Line]:
    """RapidOCR's reading, imported here: the OCR stack loads only for an ocr step (NFR-13)."""
    from app.ocr import engine

    return engine.read(image, language)


def ocr(
    data: bytes,
    kind: str,
    source: dict[str, Any],
    language: Language = "ar",
    read: Reader = engine_read,
    clock: Clock = time.monotonic,
) -> tuple[Document, list[Issue]]:
    began = clock()
    blocks, read_pages, empty, low = [], [], [], {}
    for number, image in _pages(data, kind):
        if clock() - began > MAX_SECONDS:
            raise OperationError("OCR_TIMEOUT", seconds=MAX_SECONDS)
        lines = read(image, language) if image is not None else []
        (read_pages if lines else empty).append(number)
        blocks += [{"page": number, "line": index, "text": line.text,
                    "confidence": round(line.confidence, 3)}
                   for index, line in enumerate(lines, 1)]  # fmt: skip
        below = sum(line.confidence < LOW_CONFIDENCE for line in lines)
        if below:
            low[number] = below
    if not blocks:
        raise OperationError("OCR_NO_TEXT")
    arabic = read_pages if language == "ar" else []
    return Document(blocks, source=source), _warnings(low, arabic, empty)


def page_image(data: bytes, kind: str, number: int) -> Image.Image | None:
    """One page as `ocr` saw it, for the review screen; None without an image (P16.4)."""
    if kind != "pdf":
        return _upright(data) if number == 1 else None
    from pypdf import PdfReader  # loads only for a PDF (NFR-13)

    pages = PdfReader(io.BytesIO(data)).pages
    return _largest_image(pages[number - 1], number) if number <= len(pages) else None


def _upright(data: bytes) -> Image.Image:
    return ImageOps.exif_transpose(Image.open(io.BytesIO(data)))


def _pages(data: bytes, kind: str) -> Iterator[tuple[int, Image.Image | None]]:
    if kind != "pdf":
        yield 1, _upright(data)
        return
    from pypdf import PdfReader  # loads only for a PDF (NFR-13)

    reader = PdfReader(io.BytesIO(data))
    pages = len(reader.pages)
    if pages > MAX_PAGES:
        raise OperationError("OCR_TOO_MANY_PAGES", pages=pages, limit=MAX_PAGES)
    for number, page in enumerate(reader.pages, 1):
        yield number, _largest_image(page, number)


def _largest_image(page, number: int) -> Image.Image | None:
    """The page's largest image XObject, decoded only once its stated size is within limits."""
    xobjects = page["/Resources"].get("/XObject", {}) if "/Resources" in page else {}
    sizes = {name: int(obj["/Width"]) * int(obj["/Height"])
             for name, ref in xobjects.items()
             if (obj := ref.get_object()).get("/Subtype") == "/Image"}  # fmt: skip
    if not sizes:
        return None
    name = max(sizes, key=sizes.get)
    if sizes[name] > MAX_PIXELS:
        raise OperationError("OCR_IMAGE_TOO_LARGE", page=number, pixels=sizes[name],
                             limit=MAX_PIXELS)  # fmt: skip
    from pypdf import apply_configuration  # loads only for a PDF (NFR-13)

    try:
        # pypdf counts 4 bytes per colour pixel, and stops at 18.75 MP by default.
        with apply_configuration(image_maximum_buffer_size=4 * MAX_PIXELS):
            return page.images[name].image
    except (OSError, ValueError) as error:
        raise OperationError("OCR_INVALID", page=number) from error


def _warnings(low: dict[int, int], arabic: list[int], empty: list[int]) -> list[Issue]:
    warnings = []
    if low:
        warnings.append(Issue(code="OCR_LOW_CONFIDENCE", path="file",
                              params={"pages": list(low)[:LISTED],
                                      "count": sum(low.values())}))  # fmt: skip
    if arabic:
        warnings.append(Issue(code="OCR_ARABIC_REVIEW", path="file",
                              params={"pages": arabic[:LISTED], "count": len(arabic)}))  # fmt: skip
    if empty:
        warnings.append(Issue(code="OCR_PAGES_WITHOUT_TEXT", path="file",
                              params={"pages": empty[:LISTED], "count": len(empty)}))  # fmt: skip
    return warnings
