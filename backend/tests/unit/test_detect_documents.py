"""P15 detection (formats_b_design.md decision 1; S-30, S-41, S-42; D5 / T15.4): PDF, DOCX, PPTX."""

import io

import pytest
from pypdf import PdfWriter
from test_detect_formats import ole_stream_named, zipped

from app.db import models as m
from app.files.detect import detect
from app.files.service import complete
from app.files.zip_safety import inspect

DOCX_TYPES = (
    b'<Types><Override PartName="/word/document.xml" ContentType="application/'
    b'vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
)
PPTX_TYPES = (
    b'<Types><Override PartName="/ppt/presentation.xml" ContentType="application/'
    b'vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>'
)
MACRO_DOCX_TYPES = DOCX_TYPES.replace(b"document.main+xml", b"document.macroEnabled.main+xml")


def pdf(password: str | None = None, owner: str | None = None) -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    if password is not None:
        writer.encrypt(password, owner, algorithm="AES-256")
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def docx(**extra: bytes) -> bytes:
    return zipped(**{"[Content_Types].xml": DOCX_TYPES, "word/document.xml": b"<w:document/>"},
                  **extra)  # fmt: skip


def pptx(**extra: bytes) -> bytes:
    return zipped(**{"[Content_Types].xml": PPTX_TYPES, "ppt/presentation.xml": b"<p:p/>"},
                  **extra)  # fmt: skip


def test_a_pdf_is_pdf_and_bytes_that_only_claim_to_be_one_are_corrupt():
    assert detect(pdf()) == "pdf"
    assert detect(b"%PDF-1.7\n") == "FILE_CORRUPT"


@pytest.mark.parametrize("error", [ValueError, RecursionError, KeyError, TypeError])
def test_any_pypdf_failure_on_a_damaged_pdf_is_corrupt(monkeypatch, error):
    """pypdf raises more than PyPdfError on damaged input; none of it may reach the upload."""

    def broken(_stream):
        raise error("damaged")

    monkeypatch.setattr("app.files.detect.PdfReader", broken)
    assert detect(pdf()) == "FILE_CORRUPT"


def test_a_password_protected_pdf_is_refused():
    assert detect(pdf(password="secret")) == "FILE_ENCRYPTED"


def test_a_pdf_locked_only_by_an_owner_password_opens_as_pdf():
    """It opens without a password (it only limits printing or copying), like many statements."""
    assert detect(pdf(password="", owner="owner secret")) == "pdf"


def test_word_and_powerpoint_packages_are_docx_and_pptx():
    assert detect(docx()) == "docx"
    assert detect(pptx()) == "pptx"


@pytest.mark.parametrize("data", [
    docx(**{"word/vbaProject.bin": b"macros"}),
    pptx(**{"ppt/vbaProject.bin": b"macros"}),
    zipped(**{"[Content_Types].xml": MACRO_DOCX_TYPES, "word/document.xml": b"<w:document/>"}),
])  # fmt: skip
def test_docm_and_pptm_are_refused(data):
    assert detect(data) == "FILE_MACROS"


@pytest.mark.parametrize("stream", ["WordDocument", "PowerPoint Document"])
def test_old_word_and_powerpoint_files_get_the_convert_guidance(stream):
    assert detect(ole_stream_named(stream)) == "FILE_LEGACY_OFFICE"


def test_documents_inside_a_zip_are_members():
    members = inspect(zipped(**{"a.pdf": pdf(), "b.docx": docx(), "c.pptx": pptx()}))

    assert [m["detected_type"] for m in members] == ["pdf", "docx", "pptx"]


class Storage:
    def __init__(self, data: bytes) -> None:
        self.data = data

    def exists(self, key: str) -> bool:
        return True

    def open(self, key: str) -> bytes:
        return self.data

    def delete(self, key: str) -> None:
        self.data = b""


@pytest.mark.parametrize("package", [docx, pptx])
def test_a_document_bomb_is_stopped_by_the_zip_limits(package):
    data = package(**{"padding.xml": b" " * 5_000_000})
    row = m.File(storage_key="k", size=len(data))

    complete(row, Storage(data))

    assert (row.status, row.rejection_code) == ("rejected", "ZIP_RATIO_EXCEEDED")


def test_a_damaged_package_is_corrupt_not_a_crash():
    """A seeded fuzz over a DOCX: detection reads `[Content_Types].xml`, so it must survive bad
    headers, unknown methods and encrypted members (found by fuzzing at P15.5)."""
    import random

    rng = random.Random(3)  # noqa: S311 (a reproducible fuzz, not a secret)
    base = docx(**{"word/styles.xml": b"<w:styles/>" * 50})
    for _ in range(3000):
        data = bytearray(base)
        for _ in range(rng.randint(1, 8)):
            data[rng.randrange(len(data))] = rng.randrange(256)
        detect(bytes(data))
