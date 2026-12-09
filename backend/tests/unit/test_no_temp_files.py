"""S-13, S-35: runs never write to disk, so there is no temp dir for a quota to bound.

Every parser and operation works on bytes in memory, inside the input limits (S-31, S-32) and the
time limits. The only disk writes in `app/` are the local storage backend and the contract export
scripts. If a parser ever needs disk, this test fails and S-13's 500 MiB quota must come with it.
"""

import ast
import re

import pytest

from app.config import REPO_ROOT

APP_DIR = REPO_ROOT / "backend" / "app"
PROCESSING = ("core", "ops", "files")
"""The code that runs inside a node: the engine, the operations and the file readers."""
WRITE_METHODS = {"write_bytes", "write_text", "mkdir", "touch"}
MODE = re.compile(r"[rwxabt+]{1,3}")
"""A file mode; anything else (`archive.open("[Content_Types].xml")`) is a name, not a mode."""


def _write_mode(node: ast.Call) -> bool:
    """`open(file, mode)` or `path.open(mode)` with a mode that writes."""
    position = 0 if isinstance(node.func, ast.Attribute) else 1
    args = node.args[position : position + 1] + [k.value for k in node.keywords if k.arg == "mode"]
    modes = [a.value for a in args if isinstance(a, ast.Constant) and isinstance(a.value, str)]
    return any(MODE.fullmatch(mode) and set(mode) & set("wax+") for mode in modes)


def violations(source: str, processing: bool) -> list[str]:
    """`tempfile` anywhere; in processing code, also any write to the filesystem."""
    found = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            found += [f"{node.lineno}: import tempfile" for a in node.names if a.name == "tempfile"]
        elif isinstance(node, ast.ImportFrom) and node.module == "tempfile":
            found.append(f"{node.lineno}: from tempfile import")
        elif processing and isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
            if name in WRITE_METHODS or (name == "open" and _write_mode(node)):
                found.append(f"{node.lineno}: {name}()")
    return found


SOURCES = sorted(APP_DIR.rglob("*.py"))


def _is_processing(path) -> bool:
    return path.relative_to(APP_DIR).parts[0] in PROCESSING


def test_the_scan_covers_the_processing_code():
    assert {p.relative_to(APP_DIR).parts[0] for p in SOURCES if _is_processing(p)} == set(
        PROCESSING
    )


@pytest.mark.parametrize("path", SOURCES, ids=lambda path: str(path.relative_to(APP_DIR)))
def test_runs_never_write_to_disk(path):
    assert violations(path.read_text(encoding="utf-8"), _is_processing(path)) == []


@pytest.mark.parametrize(
    "source",
    [
        "import tempfile",
        "from tempfile import mkdtemp",
        "path.write_bytes(data)",
        "path.write_text(text)",
        "open(name, 'wb')",
        "open(name, mode='a')",
        "path.open('x')",
        "folder.mkdir()",
    ],
)
def test_the_scan_catches_each_form(source):
    assert violations(source, processing=True) != []


@pytest.mark.parametrize("source", [
    "open(name)", "open(name, 'rb')", "path.read_bytes()",
    "archive.open('[Content_Types].xml')",
])  # fmt: skip
def test_reading_is_allowed(source):
    assert violations(source, processing=True) == []


def test_outside_processing_only_tempfile_is_banned():
    assert violations("path.write_bytes(data)", processing=False) == []
    assert violations("import tempfile", processing=False) != []
