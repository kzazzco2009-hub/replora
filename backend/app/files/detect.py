"""What a file really is, from its bytes (P6.3, S-30), and a safe name to show (S-33).

The extension and the client's content type are never trusted. The allow-list (Phase 14,
docs/formats_design.md decision 1): ZIP; XLSX (a ZIP holding a workbook, macros refused, S-39);
XLS (an OLE workbook, password-protected refused); XML (DTDs and entities refused, S-38; HTML
and SVG are not data); JSON; and text: CSV when the first line names two or more columns, else
TXT. Text is UTF-8, UTF-16 or UTF-32 with a BOM, UTF-8, or Windows-1256 (Arabic Excel exports).
Phase 15 (formats_b_design.md decision 1): PDF (password-protected refused, S-41), DOCX and PPTX
(macros refused, S-42), and old DOC and PPT files refused with "save as" guidance (D5).
Phase 16 (ocr_design.md decision 1): PNG, JPEG and WEBP, at most 20 MP, decided from the header
before any decode (S-43). Executables, other images and other markup are refused, even when
renamed.
"""

import codecs
import csv
import io
import json
import re
import unicodedata
import warnings
import zipfile
import zlib
from typing import TYPE_CHECKING

import xlrd
from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring
from PIL import Image
from xlrd.compdoc import CompDocError

if TYPE_CHECKING:
    from pypdf import PdfReader

ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06")
OLE_MAGIC = b"\xd0\xcf\x11\xe0"
PDF_MAGIC = b"%PDF-"
IMAGE_MAGIC = {b"\x89PNG\r\n\x1a\n": "png", b"\xff\xd8\xff": "jpg"}
IMAGE_FORMATS = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}
MAX_PIXELS = 20_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
"""S-43: every decode in the app refuses more; detection refuses it before decoding."""
REFUSED_MAGIC = (b"MZ", b"\x7fELF", b"GIF8")
"""Executables and other images: known not to be supported."""
PACKAGES = {"xl/workbook.xml": "xlsx", "word/document.xml": "docx", "ppt/presentation.xml": "pptx"}
"""Office Open XML: the main part that names the package."""
LEGACY_OFFICE = tuple(name.encode("utf-16-le") for name in ("WordDocument", "PowerPoint Document"))
BOMS = ((codecs.BOM_UTF32_LE, "utf-32"), (codecs.BOM_UTF32_BE, "utf-32"),
        (codecs.BOM_UTF8, "utf-8-sig"), (codecs.BOM_UTF16_LE, "utf-16"),
        (codecs.BOM_UTF16_BE, "utf-16"))  # fmt: skip
NOT_DATA = {"html", "svg"}
MAX_CONTENT_TYPES = 64 * 1024
"""A real `[Content_Types].xml` is a few KB; read no more before the ZIP limits run (S-39)."""

WINDOWS_RESERVED = {"con", "prn", "aux", "nul", *(f"{port}{n}" for port in ("com", "lpt")
                                                  for n in range(1, 10))}  # fmt: skip
MAX_NAME = 255


def decode(data: bytes) -> str | None:
    """The text, or None if the bytes aren't text in a supported encoding."""
    encodings = [name for bom, name in BOMS if data.startswith(bom)][:1] or ["utf-8", "cp1256"]
    for encoding in encodings:
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return None


def detect(data: bytes) -> str:
    """The detected type (`csv` `json` `txt` `xml` `zip` `xlsx` `xls` `pdf` `docx` `pptx` `png`
    `jpg` `webp`), or a rejection code."""
    if not data:
        return "FILE_EMPTY"
    if data.startswith(ZIP_MAGIC):
        return _zip(data)
    if data.startswith(OLE_MAGIC):
        return _ole(data)
    if data.startswith(PDF_MAGIC):
        return _pdf(data)
    if data.startswith(tuple(IMAGE_MAGIC)) or data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return _image(data)
    text = None if data.startswith(REFUSED_MAGIC) else decode(data)
    if text is None or any(ch < " " and ch not in "\t\n\r" or ch == "\x7f" for ch in text):
        return "FILE_TYPE_UNSUPPORTED"
    start = text.lstrip()[:1]
    if start == "<":
        return _xml(text)
    if start in {"{", "["}:
        try:
            json.loads(text)
        except ValueError:
            return "FILE_CORRUPT"
        return "json"
    return "csv" if _delimited(text) else "txt"


def _zip(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = set(archive.namelist())
            kinds = [kind for part, kind in PACKAGES.items() if part in names]
            if "[Content_Types].xml" not in names or not kinds:
                return "zip"
            with archive.open("[Content_Types].xml") as part:
                types = part.read(MAX_CONTENT_TYPES + 1)
    except (
        zipfile.BadZipFile,
        zlib.error,
        EOFError,
        NotImplementedError,
        ValueError,
        OSError,
        RuntimeError,
    ):  # damaged headers, unknown methods, an encrypted member
        return "FILE_CORRUPT"
    if len(types) > MAX_CONTENT_TYPES:
        return "FILE_CORRUPT"
    if any(name.endswith("vbaProject.bin") for name in names) or b"macroEnabled" in types:
        return "FILE_MACROS"
    return kinds[0]


def _ole(data: bytes) -> str:
    if "EncryptionInfo".encode("utf-16-le") in data:  # an encrypted OOXML package
        return "FILE_ENCRYPTED"
    if any(stream in data for stream in LEGACY_OFFICE):
        return "FILE_LEGACY_OFFICE"
    try:
        xlrd.open_workbook(file_contents=data, on_demand=True).release_resources()
    except CompDocError:
        return "FILE_CORRUPT"
    except xlrd.XLRDError as error:
        if "encrypted" in str(error):
            return "FILE_ENCRYPTED"
        return "FILE_TYPE_UNSUPPORTED" if "find workbook" in str(error) else "FILE_CORRUPT"
    return "xls"


def _pdf(data: bytes) -> str:
    """Opened, never rendered: the page tree is read and nothing in the file runs (S-41).

    pypdf raises more than `PyPdfError` on damaged input (RecursionError, ValueError, ...),
    so any failure here is a corrupt file, never a 500 on upload.
    """
    from pypdf import PdfReader  # loads only for a PDF (NFR-13)

    try:
        reader = PdfReader(io.BytesIO(data))
        if not unlocked(reader):
            return "FILE_ENCRYPTED"
        len(reader.pages)
    except Exception:
        return "FILE_CORRUPT"
    return "pdf"


def _image(data: bytes) -> str:
    """Pillow reads only the header in `open` and refuses more than `MAX_PIXELS` there, as a
    warning up to twice the limit (made an error here) and an error above it (S-43, T16.1)."""
    try:
        with warnings.catch_warnings(action="error", category=Image.DecompressionBombWarning):
            opened = Image.open(io.BytesIO(data))
        _decode(opened)
    except Image.DecompressionBombWarning, Image.DecompressionBombError:
        return "FILE_IMAGE_TOO_LARGE"
    except OSError, SyntaxError, ValueError:  # unreadable, truncated or broken data
        return "FILE_CORRUPT"
    return IMAGE_FORMATS.get(opened.format, "FILE_TYPE_UNSUPPORTED")


def _decode(opened: Image.Image) -> None:
    opened.load()


def unlocked(reader: PdfReader) -> bool:
    """False if the PDF needs a password to open.

    A PDF locked only by an owner password opens without one (it just limits printing or
    copying, like many bank statements), so it is decrypted with the empty password.
    """
    return not reader.is_encrypted or bool(reader.decrypt(""))


def _xml(text: str) -> str:
    if text.lstrip()[:14].lower() == "<!doctype html":
        return "FILE_TYPE_UNSUPPORTED"
    try:
        root = fromstring(text, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException:
        return "FILE_UNSAFE"
    except ParseError:
        return "FILE_CORRUPT"
    return "FILE_TYPE_UNSUPPORTED" if root.tag.rsplit("}", 1)[-1].lower() in NOT_DATA else "xml"


def _delimited(text: str) -> bool:
    """CSV when the first line names two or more columns, split by `,` `;` or tab."""
    line = text.lstrip("\r\n").splitlines()[0]
    try:
        delimiter = csv.Sniffer().sniff(line, delimiters=",;\t").delimiter
    except csv.Error:
        return False
    names = next(csv.reader([line], delimiter=delimiter))
    return len(names) >= 2 and all(name.strip() for name in names)


def safe_display_name(name: str) -> str:
    """For display only: no path, no control or bidi characters, no reserved names, ≤ 255."""
    name = unicodedata.normalize("NFC", re.split(r"[\\/]", name)[-1])
    name = "".join(ch for ch in name if unicodedata.category(ch) not in {"Cc", "Cf"})
    name = " ".join(name.split())
    if name in {"", ".", ".."}:
        return "file"
    if name.split(".")[0].lower() in WINDOWS_RESERVED:
        name = f"_{name}"
    if len(name) > MAX_NAME:
        base, dot, ext = name.rpartition(".")
        keep = dot and len(ext) <= 16
        name = f"{base[: MAX_NAME - len(ext) - 1]}.{ext}" if keep else name[:MAX_NAME]
    return name
