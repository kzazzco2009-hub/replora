"""P16.2 models (ocr_design.md "Dependencies"; S-35): fetched at build, pinned by SHA-256."""

import hashlib

import pytest

from app.ocr import models

GOOD = b"model bytes"
FAKE = {"det.onnx": ("https://example.test/det.onnx", hashlib.sha256(GOOD).hexdigest())}


def test_the_pins_are_rapidocrs_own():
    """The URLs and hashes of RapidOCR 3.10.0's manifest (`default_models.yaml`)."""
    assert {name: sha for name, (_, sha) in models.MODELS.items()} == {
        "ch_PP-OCRv5_det_mobile.onnx":
            "4d97c44a20d30a81aad087d6a396b08f786c4635742afc391f6621f5c6ae78ae",
        "arabic_PP-OCRv5_rec_mobile.onnx":
            "c1192e632d0baa9146ae5b756a0e635e3dc63c1733737ebfd1629e87144e9295",
    }  # fmt: skip
    assert all(url.startswith("https://") for url, _ in models.MODELS.values())


def test_fetch_downloads_missing_models_and_verifies_them(tmp_path):
    urls = []

    models.fetch(tmp_path, FAKE, lambda url: urls.append(url) or GOOD)

    assert (tmp_path / "det.onnx").read_bytes() == GOOD
    assert urls == ["https://example.test/det.onnx"]
    assert models.problems(tmp_path, FAKE) == []


def test_fetch_skips_a_model_that_is_already_right(tmp_path):
    (tmp_path / "det.onnx").write_bytes(GOOD)

    models.fetch(tmp_path, FAKE, lambda url: pytest.fail("no download needed"))


def test_a_download_with_the_wrong_hash_is_never_kept(tmp_path):
    with pytest.raises(ValueError, match="det.onnx"):
        models.fetch(tmp_path, FAKE, lambda url: b"tampered")

    assert not (tmp_path / "det.onnx").exists()


def test_problems_names_missing_and_changed_models(tmp_path):
    assert models.problems(tmp_path, FAKE) == ["det.onnx is missing"]
    (tmp_path / "det.onnx").write_bytes(b"changed")
    assert models.problems(tmp_path, FAKE) == ["det.onnx has the wrong SHA-256"]
