"""P15.5 one end-to-end pipeline per document format, through the API and the worker.

Each file is uploaded, detected from its bytes, drafted by a template, approved and run. Tables
in DOCX and PPTX reconcile like any table; text goes to CSV with its page, paragraph or slide.
A lossy document stops for review with its loss named. DOC files are refused at upload (D5).
"""

import sys
from pathlib import Path

import pytest
from test_format_pipelines import FOUR, run_template, warnings
from web import PAYMENTS, signed_in, upload

sys.path.insert(0, str(Path(__file__).parents[1] / "unit"))
from test_detect_formats import ole_stream_named  # noqa: E402
from test_docx_adapter import docx, p, tbl  # noqa: E402
from test_pdf_adapter import text_pdf  # noqa: E402
from test_pptx_adapter import pptx, shape, table  # noqa: E402

ORDERS = [["order_id", "amount"], ["O-101", "100"], ["O-102", "200"], ["O-103", "300"]]


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def csv_rows(client, run: dict) -> list[list[str]]:
    runs = f"/api/v1/workspaces/{client.ws}/runs/{run['id']}"
    output = client.get(f"{runs}/outputs").json()[0]
    preview = client.get(f"{runs}/outputs/{output['id']}/preview").json()
    return [row["cells"] for row in preview["rows"]]


@pytest.mark.parametrize(("name", "data"), [
    ("orders.docx", docx(p("Orders for March", "Heading1") + tbl(*ORDERS))),
    ("orders.pptx", pptx(shape("Orders", placeholder="title") + table(*ORDERS))),
])  # fmt: skip
def test_a_document_table_reconciles_like_any_table(web, name, data):
    run = run_template(web, [(name, data), ("payments.json", PAYMENTS)], "reconcile")

    assert (run["state"], run["summary"], warnings(run)) == ("SUCCEEDED", FOUR, set())


def test_a_pdf_becomes_one_csv_row_per_page(web):
    run = run_template(web, [("invoice.pdf", text_pdf(["Invoice 1001", "Total 250"]))],
                       "extract_text")  # fmt: skip

    assert run["state"] == "SUCCEEDED"
    assert csv_rows(web, run) == [["1", "Invoice 1001"], ["2", "Total 250"]]


def test_slides_and_their_notes_become_text_rows(web):
    deck = pptx(shape("Q1", placeholder="title") + shape("Sales up"), shape("Next"),
                notes={1: "Say thanks"})  # fmt: skip

    run = run_template(web, [("deck.pptx", deck)], "extract_text")

    assert csv_rows(web, run) == [["1", "Q1\nSales up\nSay thanks"], ["2", "Next"]]


def test_a_word_table_goes_to_csv(web):
    run = run_template(web, [("orders.docx", docx(tbl(*ORDERS)))], "extract_table")

    assert csv_rows(web, run) == ORDERS[1:]


def test_a_lossy_document_stops_for_review_with_its_loss_named(web):
    lossy = docx(p("Chart below") + "<w:p><w:r><w:drawing/></w:r></w:p>" + tbl(*ORDERS))

    stopped = run_template(web, [("orders.docx", lossy)], "extract_table")
    finished = run_template(web, [("orders.docx", lossy)], "extract_table", on_warning="continue")

    assert stopped["state"] == "NEEDS_REVIEW"
    assert [issue["code"] for issue in stopped["review_issues"]] == ["DOCX_OBJECTS_IGNORED"]
    assert finished["state"] == "SUCCEEDED"
    assert "DOCX_OBJECTS_IGNORED" in warnings(finished)


def test_text_extraction_needs_a_document(web):
    found = upload(web, "orders.csv", b"order_id,amount\nO-1,10\n")
    body = {"file_ids": [found["id"]], "planner": "template", "template_id": "extract_text"}

    response = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body)

    assert response.status_code == 422
    assert [error["path"] for error in response.json()["errors"]] == ["body.file_ids"]


@pytest.mark.parametrize("stream", ["WordDocument", "PowerPoint Document"])
def test_old_word_and_powerpoint_files_are_refused_at_upload(web, stream):
    found = upload(web, "old.doc", ole_stream_named(stream))

    assert (found["status"], found["rejection_code"]) == ("rejected", "FILE_LEGACY_OFFICE")


RECEIPT = (Path(__file__).parents[1] / "fixtures" / "ocr" / "en_receipt.jpg").read_bytes()


def scanned_pdf(jpeg: bytes) -> bytes:
    """The receipt as a one-page scanned PDF (no text layer), as a scanner app writes it."""
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.open(io.BytesIO(jpeg)).save(buffer, "PDF")
    return buffer.getvalue()


@pytest.mark.parametrize(("name", "data"), [("receipt.jpg", RECEIPT),
                                            ("receipt.pdf", scanned_pdf(RECEIPT))])  # fmt: skip
def test_a_photo_or_a_scan_becomes_one_csv_row_per_line(web, name, data):
    """P16.2 (ocr_design.md decisions 6, 7): `ocr` → `text_lines` → `export_csv`, in English."""
    run = run_template(web, [(name, data)], "read_scan", params={"ocr": {"language": "en"}})

    assert run["state"] == "SUCCEEDED"
    first = csv_rows(web, run)[0]
    assert first[:2] == ["1", "1"] and first[2].startswith("Payment Receipt")
    assert 0.8 <= float(first[3]) <= 1


def test_a_scan_read_as_arabic_always_stops_for_review(web):
    """D6 (2026-12-14): Arabic, the template's default, is reviewed whatever its confidence."""
    run = run_template(web, [("receipt.jpg", RECEIPT)], "read_scan")

    assert (run["state"], warnings(run)) == ("NEEDS_REVIEW", {"OCR_ARABIC_REVIEW"})


def test_reading_a_scan_needs_an_image_or_a_scanned_pdf(web):
    found = upload(web, "invoice.pdf", text_pdf(["Invoice 1001"]))
    body = {"file_ids": [found["id"]], "planner": "template", "template_id": "read_scan"}

    response = web.post(f"/api/v1/workspaces/{web.ws}/drafts", json=body)

    assert response.status_code == 422
    assert [error["path"] for error in response.json()["errors"]] == ["body.file_ids"]
