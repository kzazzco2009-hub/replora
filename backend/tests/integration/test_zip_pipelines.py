"""Operations v2 Step 2, ZIP facts (ops_step2_design.md decisions 2–4): a ZIP reads as one table.

Its facts are the result of `append_zip_tables` with default params, so a ZIP works wherever a
table does, and a ZIP that can't be one table is refused at the draft with the operation's code.
"""

import sys
from pathlib import Path

import pytest
from test_format_pipelines import FOUR, run_template, warnings
from web import PAYMENTS, signed_in, upload

sys.path.insert(0, str(Path(__file__).parents[1] / "unit"))
from test_ops_append_zip import archive  # noqa: E402
from test_pdf_adapter import text_pdf  # noqa: E402

PART1 = b"order_id,amount\nO-101,100\nO-102,200\n"
PART2 = b"order_id,amount\nO-103,300\n"
ORDERS = archive({"march/part2.csv": PART2, "march/part10.csv": b"order_id,amount\n",
                  "march/part1.csv": PART1})  # fmt: skip


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def draft(client, files: list[tuple[str, bytes]], template: str):
    ids = [upload(client, name, data)["id"] for name, data in files]
    body = {"file_ids": ids, "planner": "template", "template_id": template}
    return client.post(f"/api/v1/workspaces/{client.ws}/drafts", json=body)


def csv_rows(client, run: dict) -> list[list[str]]:
    runs = f"/api/v1/workspaces/{client.ws}/runs/{run['id']}"
    output = client.get(f"{runs}/outputs").json()[0]
    preview = client.get(f"{runs}/outputs/{output['id']}/preview").json()
    return [row["cells"] for row in preview["rows"]]


def test_extract_table_on_a_zip_appends_its_tables_into_one_csv(web):
    """Request #3: one CSV of every table in the ZIP, in natural member order."""
    definition = draft(web, [("march.zip", ORDERS)], "extract_table").json()["definition"]
    run = run_template(web, [("march.zip", ORDERS)], "extract_table")

    operations = [node["operation"]["id"] for node in definition["nodes"]]
    assert operations == ["append_zip_tables", "export_csv"]
    assert definition["inputs"][0]["targets"] == [{"node_id": "file", "port": "archive"}]
    assert definition["inputs"][0]["columns"] == ["order_id", "amount"]
    assert run["state"] == "SUCCEEDED"
    assert csv_rows(web, run) == [["O-101", "100"], ["O-102", "200"], ["O-103", "300"]]


def test_a_zip_reconciles_with_a_file_on_its_appended_columns(web):
    run = run_template(web, [("march.zip", ORDERS), ("payments.json", PAYMENTS)], "reconcile")

    assert (run["state"], run["summary"], warnings(run)) == ("SUCCEEDED", FOUR, set())


@pytest.mark.parametrize(("members", "code"), [
    ({"a.csv": PART1, "b.csv": b"id,total\n1,2\n"}, "COLUMNS_DIFFER"),
    ({"a.pdf": text_pdf(["Invoice 1"]), "notes.txt": b"hello\n"}, "ZIP_NO_TABLES"),
])  # fmt: skip
def test_a_zip_that_cant_be_one_table_is_refused_at_the_draft(web, members, code):
    response = draft(web, [("bad.zip", archive(members))], "extract_table")

    assert response.status_code == 422
    errors = response.json()["errors"]
    assert [(e["path"], e["code"]) for e in errors] == [("body.file_ids.0", code)]


def test_a_zip_member_that_isnt_a_table_is_named_when_the_run_stops_for_review(web):
    mixed = archive({"orders.csv": PART1, "scan.pdf": text_pdf(["Invoice 1"])})

    run = run_template(web, [("mixed.zip", mixed)], "extract_table")

    assert run["state"] == "NEEDS_REVIEW"
    assert [issue["code"] for issue in run["review_issues"]] == ["ZIP_MEMBERS_SKIPPED"]
