"""What a file really is, from its bytes (P6.3, S-30), and a safe name to show (S-33).

The extension and the client's content type are never trusted. The allow-list (Phase 14,
docs/formats_design.md decision 1): ZIP; XLSX (a ZIP holding a workbook, macros refused, S-39);
XLS (an OLE workbook, password-protected refused); XML (DTDs and entities refused, S-38; HTML
and SVG are not data); JSON; and text: CSV when the first line names two or more columns, else
TXT. Text is UTF-8, UTF-16 or UTF-32 with a BOM, UTF-8, or Windows-1256 (Arabic Excel exports).
Executables, PDF, images and other markup are refused, even when renamed.
"""

import codecs
import csv
import io
import json
import re
import unicodedata
import zipfile

import xlrd
from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring
from xlrd.compdoc import CompDocError

ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06")
OLE_MAGIC = b"\xd0\xcf\x11\xe0"
REFUSED_MAGIC = (b"MZ", b"\x7fELF", b"%PDF", b"\x89PNG", b"GIF8", b"\xff\xd8\xff")
"""Executables, PDF and images: known not to be supported (yet)."""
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
    """The detected type (`csv` `json` `txt` `xml` `zip` `xlsx` `xls`), or a rejection code."""
    if not data:
        return "FILE_EMPTY"
    if data.startswith(ZIP_MAGIC):
        return _zip(data)
    if data.startswith(OLE_MAGIC):
        return _ole(data)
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
            if not {"[Content_Types].xml", "xl/workbook.xml"} <= names:
                return "zip"
            with archive.open("[Content_Types].xml") as part:
                types = part.read(MAX_CONTENT_TYPES + 1)
    except zipfile.BadZipFile:
        return "FILE_CORRUPT"
    if len(types) > MAX_CONTENT_TYPES:
        return "FILE_CORRUPT"
    if "xl/vbaProject.bin" in names or b"macroEnabled" in types:
        return "FILE_MACROS"
    return "xlsx"


def _ole(data: bytes) -> str:
    if "EncryptionInfo".encode("utf-16-le") in data:  # an encrypted OOXML package
        return "FILE_ENCRYPTED"
    try:
        xlrd.open_workbook(file_contents=data, on_demand=True).release_resources()
    except CompDocError:
        return "FILE_CORRUPT"
    except xlrd.XLRDError as error:
        if "encrypted" in str(error):
            return "FILE_ENCRYPTED"
        return "FILE_TYPE_UNSUPPORTED" if "find workbook" in str(error) else "FILE_CORRUPT"
    return "xls"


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
