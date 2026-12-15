"""P16.1 detection (ocr_design.md decision 1; S-30, S-43 / T16.1): PNG, JPEG and WEBP."""

import io
import struct
import zlib

import pytest
from PIL import Image
from test_detect_formats import zipped

from app.files import detect as detect_module
from app.files.detect import MAX_PIXELS, detect
from app.files.zip_safety import inspect


def image(kind: str, size=(40, 30)) -> bytes:
    buffer = io.BytesIO()
    Image.new("L", size, 255).save(buffer, kind)
    return buffer.getvalue()


def png_header(width: int, height: int) -> bytes:
    """A PNG whose header claims `width` × `height`, with an empty pixel data chunk."""
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0))
        + _chunk(b"IDAT", b"")
    )


def _chunk(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


@pytest.mark.parametrize(("kind", "expected"), [("PNG", "png"), ("JPEG", "jpg"), ("WEBP", "webp")])
def test_png_jpeg_and_webp_are_images(kind, expected):
    assert detect(image(kind)) == expected


def test_the_pixel_limit_is_20_megapixels_everywhere():
    assert MAX_PIXELS == 20_000_000
    assert Image.MAX_IMAGE_PIXELS == MAX_PIXELS


TOO_LARGE = "FILE_IMAGE_TOO_LARGE"


@pytest.mark.parametrize(("size", "expected"), [((5000, 4000), "png"), ((5000, 4001), TOO_LARGE),
                                                ((100_000, 100_000), TOO_LARGE)])  # fmt: skip
def test_too_many_pixels_are_refused_before_decode(monkeypatch, size, expected):
    """T16.1: decided from the header. No pixel data exists, so a decode would fail as corrupt."""
    decoded = []
    monkeypatch.setattr(detect_module, "_decode", lambda opened: decoded.append(opened))

    assert detect(png_header(*size)) == expected
    assert len(decoded) == (expected == "png")


def test_a_truncated_jpeg_is_corrupt():
    data = image("JPEG", (400, 300))

    assert detect(data[: len(data) // 2]) == "FILE_CORRUPT"


def test_bytes_that_only_claim_to_be_an_image_are_corrupt():
    assert detect(b"\x89PNG\r\n\x1a\n" + b"\x00" * 20) == "FILE_CORRUPT"


@pytest.mark.parametrize("data", [b"GIF89a" + b"\x00" * 20, b"RIFF\x00\x00\x00\x00WAVEfmt "])
def test_other_images_and_riff_files_stay_unsupported(data):
    assert detect(data) == "FILE_TYPE_UNSUPPORTED"


def test_images_inside_a_zip_are_members():
    members = inspect(zipped(**{"a.png": image("PNG"), "b.jpg": image("JPEG"),
                                "c.webp": image("WEBP")}))  # fmt: skip

    assert [m["detected_type"] for m in members] == ["png", "jpg", "webp"]
