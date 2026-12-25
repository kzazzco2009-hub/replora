"""P16.2 `ocr` (ocr_design.md decisions 2–5; T16.3 CI part, T16.4; S-13, S-43).

Limits and warnings use a fake reader, so 21-page scans stay fast; one test reads a real page.
"""

import io
from pathlib import Path

import pytest
from PIL import Image

from app.core.engine.executor import OperationError
from app.ocr.engine import Line
from app.ops.ocr_adapter import MAX_PAGES, MAX_SECONDS, ocr

SOURCE = {"file": "scan.pdf", "file_id": "f1"}
SAMPLES = Path(__file__).parents[1] / "fixtures" / "ocr"


def jpeg(size=(60, 40)) -> bytes:
    buffer = io.BytesIO()
    Image.new("L", size, 255).save(buffer, "JPEG")
    return buffer.getvalue()


def scan(pages: int, size=(60, 40)) -> bytes:
    """A scanned PDF: one JPEG per page, as a scanner or a phone app writes it."""
    images = [Image.new("L", size, 255) for _ in range(pages)]
    buffer = io.BytesIO()
    images[0].save(buffer, "PDF", save_all=True, append_images=images[1:])
    return buffer.getvalue()


def reader(*pages: list[Line]):
    """Gives each call the next page's lines and records the sizes it was given."""
    seen, queue = [], list(pages)

    def read(image, language):
        seen.append((image.size, language))
        return queue.pop(0) if queue else [Line("text", 0.95)]

    read.seen = seen
    return read


def codes(warnings) -> dict:
    return {w.code: w.params for w in warnings}


def test_an_image_gives_one_block_per_line_on_page_1():
    read = reader([Line("Invoice 7", 0.97), Line("Total 9.50", 0.91)])

    document, warnings = ocr(jpeg(), "jpg", SOURCE, "en", read)

    assert document.blocks == [
        {"page": 1, "line": 1, "text": "Invoice 7", "confidence": 0.97},
        {"page": 1, "line": 2, "text": "Total 9.50", "confidence": 0.91},
    ]
    assert warnings == []


def test_a_photo_is_turned_upright_from_its_exif_before_reading():
    sideways = io.BytesIO()
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90° clockwise to view
    Image.new("L", (60, 40), 255).save(sideways, "JPEG", exif=exif)
    read = reader()

    ocr(sideways.getvalue(), "jpg", SOURCE, "ar", read)

    assert read.seen == [((40, 60), "ar")]


def test_a_scanned_pdf_reads_each_page_image():
    read = reader([Line("one", 0.9)], [Line("two", 0.9)])

    document, _ = ocr(scan(2), "pdf", SOURCE, "en", read)

    assert [(b["page"], b["text"]) for b in document.blocks] == [(1, "one"), (2, "two")]
    assert len(read.seen) == 2


@pytest.mark.parametrize(("pages", "fails"), [(MAX_PAGES, False), (MAX_PAGES + 1, True)])
def test_20_pages_pass_and_21_fail_before_any_is_read(pages, fails):
    """T16.4."""
    read = reader()
    if not fails:
        ocr(scan(pages), "pdf", SOURCE, "en", read)
        assert len(read.seen) == 20
        return
    with pytest.raises(OperationError) as failed:
        ocr(scan(pages), "pdf", SOURCE, "en", read)
    assert (failed.value.code, failed.value.params) == ("OCR_TOO_MANY_PAGES",
                                                        {"pages": 21, "limit": 20})  # fmt: skip
    assert read.seen == []


def test_reading_stops_at_the_time_limit():
    """S-13: checked between pages, under the 120 s node limit."""
    ticks = iter([0, 10, MAX_SECONDS + 1])

    with pytest.raises(OperationError) as failed:
        ocr(scan(3), "pdf", SOURCE, "en", reader(), clock=lambda: next(ticks))

    assert (failed.value.code, failed.value.params) == ("OCR_TIMEOUT", {"seconds": 100})


def test_low_confidence_lines_name_their_pages():
    """D6: any line below 0.80 sends the run to review, which shows the whole page."""
    read = reader([Line("ok", 0.95)], [Line("blur", 0.61), Line("ok", 0.9), Line("smudge", 0.7)])

    _, warnings = ocr(scan(2), "pdf", SOURCE, "en", read)

    assert codes(warnings) == {"OCR_LOW_CONFIDENCE": {"pages": [2], "count": 2}}


def test_arabic_text_always_goes_to_review_whatever_its_confidence():
    """D6 (2026-12-14): Arabic lines lose Latin words and numbers at confidence >= 0.80."""
    read = reader([Line("فاتورة 7", 0.99)], [], [Line("المجموع", 0.95)])

    _, warnings = ocr(scan(3), "pdf", SOURCE, "ar", read)

    assert codes(warnings) == {"OCR_ARABIC_REVIEW": {"pages": [1, 3], "count": 2},
                               "OCR_PAGES_WITHOUT_TEXT": {"pages": [2], "count": 1}}  # fmt: skip


def test_pages_without_text_are_named_and_no_text_at_all_fails():
    _, warnings = ocr(scan(3), "pdf", SOURCE, "en", reader([Line("a", 0.9)], [], [Line("c", 0.9)]))
    assert codes(warnings) == {"OCR_PAGES_WITHOUT_TEXT": {"pages": [2], "count": 1}}

    with pytest.raises(OperationError) as failed:
        ocr(jpeg(), "jpg", SOURCE, "en", reader([]))
    assert failed.value.code == "OCR_NO_TEXT"


def test_a_colour_page_of_exactly_20_megapixels_is_read():
    """Our limit decides, not pypdf's own, which stops a colour page at 18.75 MP."""
    buffer = io.BytesIO()
    Image.new("RGB", (5000, 4000), "white").save(buffer, "PDF")
    read = reader()

    ocr(buffer.getvalue(), "pdf", SOURCE, "en", read)

    assert read.seen == [((5000, 4000), "en")]


def test_a_page_image_over_20_megapixels_is_refused_before_decode():
    """S-43: the PDF states the image size; nothing that large is decoded."""
    data = scan(1, size=(5000, 4001))

    with pytest.raises(OperationError) as failed:
        ocr(data, "pdf", SOURCE, "en", reader())

    assert failed.value.code == "OCR_IMAGE_TOO_LARGE"
    assert failed.value.params == {"page": 1, "pixels": 20_005_000, "limit": 20_000_000}


def test_a_real_receipt_is_read_end_to_end():
    """T16.3 CI part: the engine itself, on a stress-set page."""
    document, warnings = ocr((SAMPLES / "en_receipt.jpg").read_bytes(), "jpg", SOURCE, "en")

    assert document.blocks[0]["text"].startswith("Payment Receipt")
    assert document.source == SOURCE
    assert warnings == []
