"""P16.4: a stopped run's scan text and page images, through the API (ocr_review_design.md)."""

import io
from pathlib import Path
from uuid import uuid4

import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from test_format_pipelines import run_template
from web import reconciled, signed_in

FIXTURES = Path(__file__).parents[1] / "fixtures" / "ocr"
INVOICE = (FIXTURES / "ar_invoice.jpg").read_bytes()


def scan_with_an_empty_page() -> bytes:
    """Page 1 is the Arabic invoice; page 2 has nothing on it, not even an image."""
    page = io.BytesIO()
    Image.open(io.BytesIO(INVOICE)).save(page, "PDF")
    writer = PdfWriter()
    writer.append(PdfReader(page))
    writer.add_blank_page()
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    folder = tmp_path_factory.mktemp("scan")
    url = f"sqlite:///{(folder / 'w.db').as_posix()}"
    client = signed_in(url, folder)
    run = run_template(client, [("invoice.pdf", scan_with_an_empty_page())], "read_scan")
    assert run["state"] == "NEEDS_REVIEW"
    return client, run, signed_in(url, folder, "b@example.com")


def scan_url(client, run: dict, rest: str = "") -> str:
    return f"/api/v1/workspaces/{client.ws}/runs/{run['id']}/scan{rest}"


def test_a_stopped_run_shows_what_was_read_page_by_page(world):
    client, run, _ = world

    scan = client.get(scan_url(client, run)).json()

    assert (scan["language"], scan["low_confidence"]) == ("ar", 0.8)
    assert [page["page"] for page in scan["pages"]] == [1, 2]
    lines = scan["pages"][0]["lines"]
    assert [line["line"] for line in lines] == list(range(1, len(lines) + 1))
    assert any("الجيزة" in line["text"] for line in lines)
    assert all(0 < line["confidence"] <= 1 for line in lines)
    assert scan["pages"][1]["lines"] == []


def test_the_page_image_is_a_private_jpeg(world):
    client, run, _ = world

    response = client.get(scan_url(client, run, "/pages/1/image"))

    assert (response.status_code, response.headers["content-type"]) == (200, "image/jpeg")
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert Image.open(io.BytesIO(response.content)).size == (1414, 2000)


@pytest.mark.parametrize("page", [2, 3])
def test_a_page_without_an_image_is_a_404(world, page):
    client, run, _ = world

    assert client.get(scan_url(client, run, f"/pages/{page}/image")).status_code == 404


@pytest.mark.parametrize("rest", ["", "/pages/1/image"])
def test_a_run_without_an_ocr_step_has_no_scan(world, rest):
    client, _, _ = world

    assert client.get(scan_url(client, reconciled(client), rest)).status_code == 404


@pytest.mark.parametrize("rest", ["", "/pages/1/image"])
def test_another_workspace_or_an_unknown_run_gives_404(world, rest):
    client, run, other = world

    assert other.get(scan_url(client, run, rest)).status_code == 404
    assert other.get(scan_url(other, run, rest)).status_code == 404
    assert client.get(scan_url(client, {"id": uuid4()}, rest)).status_code == 404


def test_a_deleted_file_hides_the_image_and_keeps_the_text(world):
    client, run, _ = world
    files = f"/api/v1/workspaces/{client.ws}/files"
    invoice = next(f for f in client.get(files).json()["items"]
                   if f["display_name"] == "invoice.pdf")  # fmt: skip

    assert client.delete(f"{files}/{invoice['id']}").status_code == 204

    assert client.get(scan_url(client, run, "/pages/1/image")).status_code == 404
    assert client.get(scan_url(client, run)).json()["pages"][0]["lines"]
