"""P16.2 engine (ocr_design.md decision 2; D6 spike; S-35): RapidOCR on two real sample pages.

The pages come from the D6 stress set (`stress_holdout.py`): an Arabic purchase order (its worst
page: one line below 0.80) and an English receipt, degraded like phone photos.
"""

import socket
from pathlib import Path

import pytest
from PIL import Image

from app.ocr.engine import LOW_CONFIDENCE, read

PAGES = Path(__file__).parents[1] / "fixtures" / "ocr"


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """S-35: loading the models and reading a page never opens a socket."""

    def refuse(*args, **kwargs):
        raise AssertionError("OCR tried to use the network")

    monkeypatch.setattr(socket, "socket", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)


def page(name: str) -> Image.Image:
    return Image.open(PAGES / name)


def test_an_english_receipt_is_read():
    lines = read(page("en_receipt.jpg"), "en")
    text = "\n".join(line.text for line in lines)

    for expected in ("Payment Receipt", "58621", "2026-05-10", "01240372740", "1456.00"):
        assert expected in text
    assert all(0 <= line.confidence <= 1 for line in lines)


def test_an_arabic_page_keeps_its_latin_digits():
    """Spike finding 3: the Arabic recognizer drops digit runs; the English pass adds them.

    The date is printed right to left, so the page itself shows 2026-08-14 as 14-08-2026.
    """
    text = "\n".join(line.text for line in read(page("ar_invoice.jpg"), "ar"))

    for expected in ("14-08-2026", "01298092220", "4446.00", "33704.00"):
        assert expected in text
    assert "الجيزة" in text


def test_the_worst_stress_page_has_a_line_below_the_threshold():
    """D6: this page (10.2% CER) must reach review; the rule is any line below 0.80."""
    lines = read(page("ar_invoice.jpg"), "ar")

    assert LOW_CONFIDENCE == 0.80
    assert any(line.confidence < LOW_CONFIDENCE for line in lines)


def test_lines_come_top_to_bottom():
    lines = read(page("en_receipt.jpg"), "en")

    assert lines[0].text.startswith("Payment Receipt")
