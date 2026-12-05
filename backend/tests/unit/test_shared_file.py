"""P12.2 and S-72: what a file may tell the AI planner, with and without consent to samples."""

import json

import pytest

from app.ops.shared import HeaderLooksLikeData, shared_file

ROWS = 8
CSV = b"order_id,amount\n" + b"".join(b"SECRET-%d,9%d.5\n" % (n, n) for n in range(ROWS))


def test_by_default_it_holds_metadata_and_no_cell_values():
    shared = shared_file("orders.csv", "csv", CSV, share_samples=False)

    assert shared.model_dump() == {
        "label": "orders.csv", "format": "csv", "row_count": ROWS, "sample_rows": [],
        "columns": [{"name": "order_id", "kind": "text"}, {"name": "amount", "kind": "number"}],
    }  # fmt: skip


def test_with_consent_it_adds_the_first_five_rows_only():
    shared = shared_file("orders.csv", "csv", CSV, share_samples=True)

    assert shared.sample_rows == [[f"SECRET-{n}", f"9{n}.5"] for n in range(5)]


def test_json_values_stay_out_too():
    content = json.dumps([{"name": "سارة", "total": 5}]).encode()

    assert "سارة" not in shared_file("a.json", "json", content, False).model_dump_json()


def test_a_long_sample_cell_is_cut():
    content = b"note\n" + b"x" * 500 + b"\n"

    assert shared_file("a.csv", "csv", content, True).sample_rows == [["x" * 200]]


@pytest.mark.parametrize("first", ["O-1,100", "O-1,2026-01-31", "sara@example.com,Cairo"])
@pytest.mark.parametrize("consent", [False, True])
def test_a_file_with_no_header_row_is_refused(first, consent):
    with pytest.raises(HeaderLooksLikeData):
        shared_file("a.csv", "csv", f"{first}\nO-2,200\n".encode(), consent)


@pytest.mark.parametrize("header", ["رقم الطلب,المبلغ", "id,total 2026", "Name,E-mail"])
def test_an_ordinary_header_is_accepted(header):
    assert shared_file("a.csv", "csv", f"{header}\na,b\n".encode(), False).row_count == 1
