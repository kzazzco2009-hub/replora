"""P14 detection (formats_design.md decision 1, S-30, S-38, S-39): XLSX, XLS, XML and TXT."""

import io
import struct
import tracemalloc
import zipfile

import pytest
import xlwt
from openpyxl import Workbook

from app.files.detect import detect
from app.files.zip_safety import ZipLimits, check_workbook, inspect

MACRO_TYPES = (
    b'<Types><Default ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/></Types>'
)


def xlsx(extra: dict[str, bytes] | None = None) -> bytes:
    book = Workbook()
    book.active.append(["order_id", "amount"])
    buffer = io.BytesIO()
    book.save(buffer)
    if not extra:
        return buffer.getvalue()
    out = io.BytesIO()
    with (
        zipfile.ZipFile(buffer) as source,
        zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target,
    ):
        for item in source.infolist():
            target.writestr(item, source.read(item))
        for name, content in extra.items():
            target.writestr(name, content)
    return out.getvalue()


def xls() -> bytearray:
    book = xlwt.Workbook()
    book.add_sheet("Orders").write(0, 0, "order_id")
    buffer = io.BytesIO()
    book.save(buffer)
    return bytearray(buffer.getvalue())


def ole_stream_named(name: str) -> bytes:
    """An OLE file whose `Workbook` stream is renamed, like a DOC or an encrypted XLSX."""
    data = xls()
    at = data.find("Workbook".encode("utf-16-le"))
    data[at : at + 64] = name.encode("utf-16-le").ljust(64, b"\0")
    data[at + 64 : at + 66] = struct.pack("<H", (len(name) + 1) * 2)
    return bytes(data)


def zipped(**members: bytes) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in members.items():
            archive.writestr(name, content)
    return out.getvalue()


def test_a_workbook_is_xlsx_and_a_plain_zip_stays_zip():
    assert detect(xlsx()) == "xlsx"
    assert detect(zipped(**{"orders.csv": b"a,b\n1,2\n"})) == "zip"


@pytest.mark.parametrize("extra", [
    {"xl/vbaProject.bin": b"macros"},
    {"[Content_Types].xml": MACRO_TYPES},
])  # fmt: skip
def test_a_macro_workbook_is_refused(extra):
    data = (
        xlsx(extra) if "xl/vbaProject.bin" in extra else _with_types(extra["[Content_Types].xml"])
    )

    assert detect(data) == "FILE_MACROS"


def _with_types(types: bytes) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(xlsx())) as source, zipfile.ZipFile(out, "w") as target:
        for item in source.infolist():
            content = types if item.filename == "[Content_Types].xml" else source.read(item)
            target.writestr(item, content)
    return out.getvalue()


def test_a_content_types_bomb_is_refused_without_inflating_it():
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/workbook.xml", b"<workbook/>")
        with archive.open("[Content_Types].xml", "w") as part:
            part.write(b"<Types>")
            for _ in range(64):
                part.write(b" " * 1_000_000)
    bomb = out.getvalue()

    tracemalloc.start()
    verdict = detect(bomb)
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()

    assert verdict == "FILE_CORRUPT"
    assert peak < 5_000_000


def test_a_workbook_bomb_is_stopped_by_the_zip_limits():
    assert check_workbook(xlsx()) is None
    assert check_workbook(xlsx(), ZipLimits(max_members=1000, max_total=100)) == "ZIP_TOO_LARGE"
    bomb = xlsx({"xl/worksheets/padding.xml": b" " * 5_000_000})
    assert check_workbook(bomb) == "ZIP_RATIO_EXCEEDED"


def test_a_workbook_inside_a_zip_is_a_member():
    members = inspect(zipped(**{"book.xlsx": xlsx(), "notes.txt": b"hello there\nsecond line\n"}))

    assert [(m["path"], m["detected_type"]) for m in members] == [
        ("book.xlsx", "xlsx"), ("notes.txt", "txt"),
    ]  # fmt: skip


def test_a_legacy_workbook_is_xls():
    assert detect(bytes(xls())) == "xls"


def test_a_password_protected_xls_is_encrypted():
    data = xls()
    after_bof = data.find(b"\x09\x08\x10\x00\x00\x06") + 4 + 16
    data[after_bof : after_bof + 2] = struct.pack("<H", 0x2F)  # FILEPASS

    assert detect(bytes(data)) == "FILE_ENCRYPTED"


def test_an_encrypted_xlsx_is_encrypted_and_other_ole_files_are_unsupported():
    assert detect(ole_stream_named("EncryptionInfo")) == "FILE_ENCRYPTED"
    assert detect(ole_stream_named("WordDocument")) == "FILE_TYPE_UNSUPPORTED"
    assert detect(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600) == "FILE_CORRUPT"


def test_records_in_xml_are_xml():
    assert detect(b'<?xml version="1.0"?>\n<orders><order><id>1</id></order></orders>') == "xml"
    assert detect("<طلبات><طلب>1</طلب></طلبات>".encode()) == "xml"


@pytest.mark.parametrize("payload", [
    b'<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><x>&b;</x>',
    b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>',
    b'<!DOCTYPE x SYSTEM "http://example.com/x.dtd"><x/>',
    b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY % p SYSTEM "http://example.com/p">%p;]><x/>',
])  # fmt: skip
def test_dtds_and_entities_are_unsafe(payload):
    assert detect(payload) == "FILE_UNSAFE"


@pytest.mark.parametrize(("payload", "verdict"), [
    (b"<orders><order></orders>", "FILE_CORRUPT"),
    (b"<!DOCTYPE html><html><body>x</body></html>", "FILE_TYPE_UNSUPPORTED"),
    (b"<html><body>x</body></html>", "FILE_TYPE_UNSUPPORTED"),
    (b'<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>', "FILE_TYPE_UNSUPPORTED"),
])  # fmt: skip
def test_broken_xml_and_web_markup_are_refused(payload, verdict):
    assert detect(payload) == verdict


@pytest.mark.parametrize(("data", "verdict"), [
    (b"order_id,amount\nO-1,10\n", "csv"),
    (b"order_id;amount\nO-1;10\n", "csv"),
    ("order_id,amount\nO-1,10\n".encode("utf-16"), "csv"),
    (b"Dear team,\nthe March file is late.\n", "txt"),
    (b"just one line without a delimiter", "txt"),
    ("سطر أول\r\nسطر ثان\rسطر ثالث\n".encode("utf-16"), "txt"),
])  # fmt: skip
def test_delimited_text_is_csv_and_other_text_is_txt(data, verdict):
    assert detect(data) == verdict
