"""ZIP safety (P6.4, S-32). An archive is read member by member, counting real bytes as they come.

Header sizes can lie, so they are never trusted: the counters stop a bomb (ratio or total) while
it streams, long before it is extracted. Paths are only checked, never joined to anything.
"""

import io
import re
import stat
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import PurePosixPath

from app.files.detect import detect

CHUNK = 64 * 1024


@dataclass(frozen=True)
class ZipLimits:
    max_members: int = 25
    max_total: int = 200 * 1024 * 1024
    max_ratio: int = 100


def _unsafe(name: str) -> bool:
    parts = PurePosixPath(name).parts
    return (name.startswith("/") or "\\" in name or re.match(r"^[A-Za-z]:", name) is not None
            or ".." in parts)  # fmt: skip


def _symlink(info: zipfile.ZipInfo) -> bool:
    return stat.S_ISLNK(info.external_attr >> 16)


WORKBOOK = ZipLimits(max_members=1000)
"""A workbook, document or presentation is a ZIP of many small XML parts; the byte limits are the
same (formats_design.md, formats_b_design.md)."""
PACKAGE_TYPES = {"xlsx", "docx", "pptx"}
MEMBER_TYPES = {"csv", "json", "txt", "xml", "xls", "pdf", "png", "jpg", "webp", *PACKAGE_TYPES}


def inspect(data: bytes, limits: ZipLimits = ZipLimits()) -> list[dict] | str:
    """The members `[{path, detected_type, size}]`, or the rejection code."""
    return _open(data, limits, typed=True)


def check_workbook(data: bytes, limits: ZipLimits = WORKBOOK) -> str | None:
    """None if an XLSX, DOCX or PPTX stays within the ZIP limits while it streams, else the
    rejection code."""
    verdict = _open(data, limits, typed=False)
    return verdict if isinstance(verdict, str) else None


def _open(data: bytes, limits: ZipLimits, typed: bool) -> list[dict] | str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            return _members(archive, limits, typed)
    except zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, ValueError, OSError:
        # A damaged directory gives a negative seek or a name that is not UTF-8 (ValueError).
        return "FILE_CORRUPT"


def _members(archive: zipfile.ZipFile, limits: ZipLimits, typed: bool) -> list[dict] | str:
    infos = archive.infolist()
    for info in infos:
        if _unsafe(info.filename):
            return "ZIP_UNSAFE_PATH"
        if _symlink(info):
            return "ZIP_SYMLINK"
        if info.flag_bits & 0x1:
            return "ZIP_ENCRYPTED"
    files = [info for info in infos if not info.is_dir()]
    if len(files) > limits.max_members:
        return "ZIP_TOO_MANY_MEMBERS"
    members, total = [], 0
    for info in files:
        content, size, budget = bytearray(), 0, max(info.compress_size, 1) * limits.max_ratio
        with archive.open(info) as stream:
            while chunk := stream.read(CHUNK):
                if typed:  # kept only to detect the member's type; the office check just counts
                    content += chunk
                size += len(chunk)
                total += len(chunk)
                if size > budget:
                    return "ZIP_RATIO_EXCEEDED"
                if total > limits.max_total:
                    return "ZIP_TOO_LARGE"
        if not typed:
            continue
        kind = detect(bytes(content))
        if kind == "zip":
            return "ZIP_NESTED"
        if kind not in MEMBER_TYPES:
            return "ZIP_MEMBER_UNSUPPORTED"
        members.append({"path": info.filename, "detected_type": kind, "size": size})
    return members
