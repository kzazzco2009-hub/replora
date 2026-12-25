"""P14.5 one end-to-end pipeline per new format, through the API and the worker (T14.5).

Each file is uploaded, detected from its bytes, drafted by a template, approved and run. A lossy
file stops the run for review with its loss named; once the user sets the plan to continue on
warnings, the run finishes and the loss stays on the node. Nothing is lost silently.
"""

import io
from uuid import uuid4

import pytest
import xlwt
from openpyxl import Workbook
from web import ORDERS, PAYMENTS, draft_etag, signed_in, upload

from app.worker import work_once

FOUR = {"matched": 1, "value_diff": 1, "missing_left": 1, "missing_right": 1}
ROWS = [["order_id", "amount"], ["O-101", 100], ["O-102", 200], ["O-103", 300]]


@pytest.fixture
def web(db_url, tmp_path):
    return signed_in(db_url, tmp_path)


def run_template(
    client,
    files: list[tuple[str, bytes]],
    template: str,
    on_warning: str = "review",
    params: dict[str, dict] | None = None,
) -> dict:
    """Uploads, drafts, approves and runs; `params` are set on the nodes of each operation id."""
    found = [upload(client, name, data) for name, data in files]
    assert [f["status"] for f in found] == ["ready"] * len(files)
    body = {"file_ids": [f["id"] for f in found], "planner": "template", "template_id": template}
    draft = client.post(f"/api/v1/workspaces/{client.ws}/drafts", json=body)
    assert draft.status_code == 201, draft.json()
    draft = draft.json()
    if on_warning != "review" or params:
        definition = draft["definition"] | {"review_policy": {"on_warning": on_warning}}
        for node in definition["nodes"]:
            node["params"] |= (params or {}).get(node["operation"]["id"], {})
        draft = client.patch(f"/api/v1/workspaces/{client.ws}/drafts/{draft['id']}",
                             json={"definition": definition},
                             headers={"If-Match": draft_etag(client, draft)}).json()  # fmt: skip
    runs = f"/api/v1/workspaces/{client.ws}/runs"
    run = client.post(runs, json={"draft_id": draft["id"]},
                      headers={"Idempotency-Key": str(uuid4())}).json()  # fmt: skip
    client.post(f"{runs}/{run['id']}/approve", json={"plan_hash": run["plan_hash"]},
                headers={"Idempotency-Key": str(uuid4())})  # fmt: skip
    while work_once(client.app.state.sessions, client.app.state.storage):
        pass
    return client.get(f"{runs}/{run['id']}").json()


def warnings(run: dict) -> set[str]:
    return {w["code"] for node in run["nodes"] for w in node["warnings"]}


def xlsx() -> bytes:
    book = Workbook()
    book.active.title = "Orders"
    for row in ROWS:
        book.active.append(row)
    book.create_sheet("Notes").append(["kept out"])
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def xls() -> bytes:
    book = xlwt.Workbook()
    sheet = book.add_sheet("Orders")
    for r, row in enumerate(ROWS):
        for c, value in enumerate(row):
            sheet.write(r, c, value)
    sheet.write_merge(5, 5, 0, 1, "")
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


XML = ("<orders><meta><by>ERP</by></meta>"
       + "".join(f'<order order_id="{i}"><amount>{a}</amount></order>' for i, a in ROWS[1:])
       + "</orders>").encode()  # fmt: skip


@pytest.mark.parametrize(("name", "data", "lossy"), [
    ("orders.xlsx", xlsx(), "SHEETS_IGNORED"),
    ("orders.xls", xls(), "SHEET_MERGED"),
    ("orders.xml", XML, "XML_ELEMENTS_IGNORED"),
])  # fmt: skip
def test_each_format_reconciles_and_never_hides_its_losses(web, name, data, lossy):
    files = [(name, data), ("payments.json", PAYMENTS)]

    stopped = run_template(web, files, "reconcile")
    finished = run_template(web, files, "reconcile", on_warning="continue")

    assert stopped["state"] == "NEEDS_REVIEW"
    assert [issue["code"] for issue in stopped["review_issues"]] == [lossy]
    assert (finished["state"], finished["summary"]) == ("SUCCEEDED", FOUR)
    assert lossy in warnings(finished)


def test_a_clean_workbook_reconciles_without_review(web):
    book = Workbook()
    for row in ROWS:
        book.active.append(row)
    buffer = io.BytesIO()
    book.save(buffer)

    run = run_template(web, [("orders.xlsx", buffer.getvalue()), ("payments.json", PAYMENTS)],
                       "reconcile")  # fmt: skip

    assert (run["state"], run["summary"], warnings(run)) == ("SUCCEEDED", FOUR, set())


def test_text_files_merge_line_by_line(web):
    first, second = b"first note\nsecond note\n", "ملاحظة ثالثة\r\n".encode("utf-16")

    run = run_template(web, [("a.txt", first), ("b.txt", second)], "merge")

    assert run["state"] == "SUCCEEDED"
    preview = web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/outputs").json()[0]
    rows = web.get(f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/outputs/{preview['id']}"
                   "/preview").json()["rows"]  # fmt: skip
    assert [row["cells"] for row in rows] == [["first note"], ["second note"], ["ملاحظة ثالثة"]]


def test_the_csv_pipeline_is_unchanged(web):
    run = run_template(web, [("orders.csv", ORDERS), ("payments.json", PAYMENTS)], "reconcile")

    assert run["summary"] == FOUR


SALES = ("name,phone,amount,due\n"
         " Mona  Adel ,٠١٠١,999,05/03/2026\n"
         "Omar Said,0102,1500,28/02/2026\n"
         "Mona Adel,0101,12000,17/03/2026\n").encode()  # fmt: skip
SALES_COLUMNS = ["name", "phone", "amount", "due"]


@pytest.mark.parametrize(("template", "params", "columns", "rows"), [
    ("clean", {"clean_text": {"columns": ["name", "phone"], "digits": "latin"}},
     SALES_COLUMNS, [["Mona Adel", "0101", "999", "05/03/2026"]]),
    ("filter", {"filter_rows": {"column": "amount", "test": "greater", "value": "1000",
                                "as": "number"}},
     SALES_COLUMNS, [["Omar Said", "0102", "1500", "2026-02-28"]]),
    ("filter", {"filter_rows": {"column": "due", "test": "between", "value": "2026-03-01",
                                "upper": "2026-03-31", "as": "date"}},
     SALES_COLUMNS, [[" Mona  Adel ", "٠١٠١", "999", "2026-03-05"]]),
    ("sort", {"sort_rows": {"by": ["due"]}},
     SALES_COLUMNS, [["Omar Said", "0102", "1500", "2026-02-28"]]),
    ("sort", {"sort_rows": {"by": ["amount"], "descending": ["amount"]}},
     SALES_COLUMNS, [["Mona Adel", "0101", "12000", "2026-03-17"]]),
    ("dedupe", {"dedupe_rows": {"columns": ["name"]}},
     SALES_COLUMNS, [[" Mona  Adel ", "٠١٠١", "999", "05/03/2026"]]),
    ("choose_columns", {"select_columns": {"columns": ["due", "phone"]}},
     ["due", "phone"], [["05/03/2026", "٠١٠١"]]),
    ("split_column", {"split_column": {"column": "due", "separator": "/",
                                       "into": ["day", "month", "year"]}},
     ["name", "phone", "amount", "day", "month", "year"],
     [[" Mona  Adel ", "٠١٠١", "999", "05", "03", "2026"]]),
    ("join_columns", {"merge_columns": {"columns": ["amount", "due"], "into": "both",
                                        "separator": " @ "}},
     ["name", "phone", "both"], [[" Mona  Adel ", "٠١٠١", "999 @ 05/03/2026"]]),
    ("summarize", {"group_rows": {"by": ["due"], "period_column": "due", "sum": ["amount"]}},
     ["due (month)", "count", "amount (sum)"],
     [["2026-03", "2", "12999"], ["2026-02", "1", "1500"]]),
    ("pivot", {"pivot_table": {"rows": "name", "columns": "due", "period": "month",
                               "value": "amount"}},
     ["name", "2026-02", "2026-03"], [["Mona  Adel", "", "999"], ["Omar Said", "1500", ""]]),
    ("calculate", {"compute_column": {"into": "with VAT", "formula": "[amount] * 1.14"}},
     [*SALES_COLUMNS, "with VAT"], [[" Mona  Adel ", "٠١٠١", "999", "2026-03-05", "1138.86"]]),
])  # fmt: skip
def test_each_step_template_runs_to_its_csv(web, template, params, columns, rows):
    """Operations v2 Step 1 for template users (owner, #498 Q1). `rows` are the first ones."""
    run = run_template(web, [("sales.csv", SALES)], template, params=params)

    assert run["state"] == "SUCCEEDED", run
    outputs = f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/outputs"
    preview = web.get(f"{outputs}/{web.get(outputs).json()[0]['id']}/preview").json()
    assert [c if isinstance(c, str) else c["name"] for c in preview["columns"]] == columns
    assert [row["cells"] for row in preview["rows"]][: len(rows)] == rows


def test_lookup_brings_columns_and_every_total_traces_back_to_its_rows(web):
    """Operations v2 Step 2a: a lookup's row names both files, a group's row every row in it."""
    customers = "customer,city\nC1,القاهرة\nC2,Giza\n".encode()
    orders = b"order,customer,amount\nO-1,C2,5\nO-2,C1,7\nO-3,C2,1\n"
    run = run_template(web, [("orders.csv", orders), ("customers.csv", customers)], "lookup",
                       params={"lookup_columns": {"key": "customer",
                                                  "columns": ["city"]}})  # fmt: skip
    assert run["state"] == "SUCCEEDED", run
    cells, lineage = first_output(web, run)
    assert cells == [["O-1", "C2", "5", "Giza"], ["O-2", "C1", "7", "القاهرة"],
                     ["O-3", "C2", "1", "Giza"]]  # fmt: skip
    assert [s["row"] for s in lineage["sources"]] == [2, 3]
    assert len({s["file_id"] for s in lineage["sources"]}) == 2

    many = b"branch,amount\n" + b"Giza,1\n" * 130
    run = run_template(web, [("many.csv", many)], "summarize",
                       params={"group_rows": {"by": ["branch"], "sum": ["amount"]}})  # fmt: skip
    cells, lineage = first_output(web, run)
    assert cells == [["Giza", "130", "130"]]
    assert (len(lineage["sources"]), lineage["sources_total"]) == (100, 130)
    assert lineage["operations"][-1] == {"id": "group_rows", "version": 1}


def first_output(web, run) -> tuple[list[list[str]], dict]:
    """The rows of the run's first output, and the lineage of its first row."""
    outputs = f"/api/v1/workspaces/{web.ws}/runs/{run['id']}/outputs"
    one = f"{outputs}/{web.get(outputs).json()[0]['id']}"
    rows = web.get(f"{one}/preview").json()["rows"]
    return [row["cells"] for row in rows], web.get(f"{one}/rows/0/lineage").json()


def test_a_result_that_looks_like_a_spreadsheet_formula_is_escaped(web):
    """S-37 holds for calculated cells too."""
    params = {"compute_column": {"into": "x", "formula": 'if([a] = 1, "=1+1", "")'}}
    run = run_template(web, [("a.csv", b"a,b\n1,2\n")], "calculate", params=params)
    assert first_output(web, run)[0] == [["1", "2", "'=1+1"]]
