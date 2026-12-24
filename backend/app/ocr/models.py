"""The OCR models RapidOCR doesn't ship (ocr_design.md "Dependencies"; S-35).

RapidOCR would download the Arabic models on first use: a network call from an operation into a
read-only filesystem. They are fetched at build time instead (`uv run python -m app.ocr.models`,
in CI and before a deploy), checked against the SHA-256 pinned here, and loaded by path.
"""

import hashlib
import urllib.request
from collections.abc import Callable, Mapping
from pathlib import Path

FOLDER = Path(__file__).resolve().parents[2] / "models" / "ocr"
SOURCE = "https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv5"
MODELS = {
    "ch_PP-OCRv5_det_mobile.onnx": (
        f"{SOURCE}/det/ch_PP-OCRv5_det_mobile.onnx",
        "4d97c44a20d30a81aad087d6a396b08f786c4635742afc391f6621f5c6ae78ae",
    ),
    "arabic_PP-OCRv5_rec_mobile.onnx": (
        f"{SOURCE}/rec/arabic_PP-OCRv5_rec_mobile.onnx",
        "c1192e632d0baa9146ae5b756a0e635e3dc63c1733737ebfd1629e87144e9295",
    ),
}
"""As in RapidOCR 3.10.0's own manifest (`default_models.yaml`)."""

Pins = Mapping[str, tuple[str, str]]


def _download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as response:  # noqa: S310 (pinned https URLs)
        return response.read()


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def problems(folder: Path = FOLDER, pins: Pins = MODELS) -> list[str]:
    """What is wrong with the models on disk; empty when every one is there and unchanged."""
    found = []
    for name, (_, sha) in pins.items():
        path = folder / name
        if not path.exists():
            found.append(f"{name} is missing")
        elif _sha256(path.read_bytes()) != sha:
            found.append(f"{name} has the wrong SHA-256")
    return found


def fetch(
    folder: Path = FOLDER, pins: Pins = MODELS, download: Callable[[str], bytes] = _download
) -> None:
    """Download each model that is missing or changed; a file is kept only if its hash matches."""
    folder.mkdir(parents=True, exist_ok=True)
    for name, (url, sha) in pins.items():
        path = folder / name
        if path.exists() and _sha256(path.read_bytes()) == sha:
            continue
        data = download(url)
        if _sha256(data) != sha:
            raise ValueError(f"{name}: the download does not match its pinned SHA-256")
        path.write_bytes(data)


if __name__ == "__main__":
    fetch()
    print(f"OCR models ready in {FOLDER}")
