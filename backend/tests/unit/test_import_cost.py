"""NFR-13: an API cold start loads no OCR stack (RapidOCR, OpenCV, onnxruntime), openpyxl or pypdf.

They are slow to import (openpyxl also loads numpy), so only the code that reads or writes such
a file loads them.
"""

import subprocess
import sys

HEAVY = ("rapidocr", "cv2", "onnxruntime", "openpyxl", "numpy", "pypdf")


def test_importing_the_app_leaves_the_heavy_libraries_unloaded():
    code = f"import sys, app.main; print(sorted(m for m in {HEAVY!r} if m in sys.modules))"

    command = [sys.executable, "-c", code]  # our own interpreter and code
    loaded = subprocess.run(command, capture_output=True, text=True, check=True)  # noqa: S603

    assert loaded.stdout.strip() == "[]"


def test_nothing_loads_pillow_imagemath():
    """CI ignores CVE-2026-137940 (`ImageMath` division) only while this holds."""
    code = "import sys, app.main, app.ocr.engine; print('PIL.ImageMath' in sys.modules)"

    command = [sys.executable, "-c", code]  # our own interpreter and code
    loaded = subprocess.run(command, capture_output=True, text=True, check=True)  # noqa: S603

    assert loaded.stdout.strip() == "False"
