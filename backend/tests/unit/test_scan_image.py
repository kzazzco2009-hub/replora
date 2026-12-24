"""P16.4: one page of a scan as the JPEG the review screen shows (S-43)."""

import io

import pytest
from PIL import Image
from test_ocr_operation import scan

from app.core.engine.executor import OperationError
from app.files import detect
from app.ops.ocr_adapter import page_image
from app.ops.page_jpeg import page_jpeg


def photo(size=(60, 40), **metadata) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, "white").save(buffer, "JPEG", **metadata)
    return buffer.getvalue()


def opened(jpeg: bytes) -> Image.Image:
    return Image.open(io.BytesIO(jpeg))


def test_a_photo_is_upright_and_carries_no_metadata():
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90° clockwise to view
    exif[0x010F] = "PhoneMaker"
    data = photo(exif=exif, comment=b"private note", xmp=b"<x>private xmp</x>")
    assert b"PhoneMaker" in data and b"private note" in data and b"private xmp" in data

    made = page_jpeg(page_image(data, "jpg", 1))

    assert (opened(made).format, opened(made).size) == ("JPEG", (40, 60))
    assert not opened(made).getexif()
    assert b"PhoneMaker" not in made and b"private" not in made


@pytest.mark.parametrize(("size", "shown"), [((4000, 1000), (2000, 500)), ((300, 200), (300, 200))])
def test_the_longer_side_is_at_most_2000_px_and_never_enlarged(size, shown):
    assert opened(page_jpeg(page_image(photo(size), "jpg", 1))).size == shown


def test_a_pdf_gives_the_image_of_the_page_asked_for():
    first, second = Image.new("L", (60, 40), 255), Image.new("L", (30, 80), 255)
    buffer = io.BytesIO()
    first.save(buffer, "PDF", save_all=True, append_images=[second])

    assert page_image(buffer.getvalue(), "pdf", 2).size == (30, 80)


@pytest.mark.parametrize(("data", "kind"), [(photo(), "jpg"), (scan(1), "pdf")])
def test_a_page_past_the_end_has_no_image(data, kind):
    assert page_image(data, kind, 2) is None


def test_an_oversized_page_image_is_refused_before_it_is_decoded(monkeypatch):
    monkeypatch.setattr("app.ops.ocr_adapter.MAX_PIXELS", 100)

    with pytest.raises(OperationError) as refused:
        page_image(scan(1), "pdf", 1)

    assert refused.value.code == "OCR_IMAGE_TOO_LARGE"
    assert Image.MAX_IMAGE_PIXELS == detect.MAX_PIXELS
