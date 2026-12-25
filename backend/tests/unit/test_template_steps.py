"""P3.9 TemplatePlanner: the one-step templates (operations v2 Step 1; owner, #498 Q1)."""

import pytest

from app.core.planner.template import TEMPLATES, Column, FileFacts, plan
from app.core.validator import validate
from app.ops.registry import REGISTRY

STEPS = {
    "clean": "clean_text",
    "filter": "filter_rows",
    "sort": "sort_rows",
    "dedupe": "dedupe_rows",
    "choose_columns": "select_columns",
    "split_column": "split_column",
    "join_columns": "merge_columns",
    "summarize": "group_rows",
    "pivot": "pivot_table",
    "calculate": "compute_column",
}
ORDERS = FileFacts(label="orders.csv", format="csv", columns=[
    Column(name="name", kind="text"), Column(name="amount", kind="number"),
    Column(name="due", kind="date")])  # fmt: skip


def params(draft, op):
    return next(n.params for n in draft.definition.nodes if n.operation.id == op)


@pytest.mark.parametrize("template_id", STEPS)
def test_a_step_template_reads_one_file_runs_its_step_and_exports(template_id):
    draft = plan(template_id, [ORDERS])
    ops = [n.operation.id for n in draft.definition.nodes]
    assert (ops[0], ops[-2:]) == ("parse_csv", [STEPS[template_id], "export_csv"])
    assert draft.explanation.key == f"plans.{template_id}"
    assert draft.explanation.params == {"file": "orders.csv"}
    assert TEMPLATES[template_id].max_inputs == 1


@pytest.mark.parametrize("template_id", STEPS)
def test_only_the_users_choices_are_missing(template_id):
    """The plan never guesses a column to keep, split or filter by: the form asks for it."""
    missing = {(e.code, e.params["field"]) for e in
               validate(plan(template_id, [ORDERS]).definition, REGISTRY).errors}  # fmt: skip
    asked = {"clean": [], "dedupe": [], "filter": ["column", "test"], "sort": ["by"],
             "choose_columns": ["columns"], "split_column": ["column", "separator", "into"],
             "join_columns": ["columns", "into"], "summarize": ["by"],
             "pivot": ["rows", "columns", "value"], "calculate": ["into", "formula"]}  # fmt: skip
    assert missing == {("PARAM_INVALID", field) for field in asked[template_id]}


def test_clean_starts_with_the_text_columns_ticked():
    assert params(plan("clean", [ORDERS]), "clean_text") == {"columns": ["name"]}
    numbers = ORDERS.model_copy(update={"columns": ORDERS.columns[1:2]})
    assert params(plan("clean", [numbers]), "clean_text") == {"columns": ["amount"]}


def test_sort_knows_numbers_and_dates_so_10_never_comes_before_9():
    draft = plan("sort", [ORDERS])
    assert params(draft, "sort_rows") == {"numbers": ["amount"], "dates": ["due"]}


@pytest.mark.parametrize("template_id", ["sort", "filter", "summarize", "pivot", "calculate"])
def test_dates_are_rewritten_as_iso_before_they_are_compared(template_id):
    draft = plan(template_id, [ORDERS])
    assert params(draft, "normalize") == {"dates": ["due"]}
    plain = ORDERS.model_copy(update={"columns": ORDERS.columns[:2]})
    ops = [n.operation.id for n in plan(template_id, [plain]).definition.nodes]
    assert "normalize" not in ops


@pytest.mark.parametrize("template_id", STEPS)
def test_a_step_template_takes_exactly_one_file(template_id):
    with pytest.raises(ValueError, match="needs 1 files"):
        plan(template_id, [ORDERS, ORDERS])


def test_a_scan_is_read_before_the_step():
    scan = ORDERS.model_copy(update={"format": "png", "reads": "scan"})
    ops = [n.operation.id for n in plan("clean", [scan]).definition.nodes]
    assert ops == ["ocr", "text_lines", "clean_text", "export_csv"]


def lookup(table: list[Column], other: list[Column]):
    files = [FileFacts(label="orders.csv", format="csv", columns=table),
             FileFacts(label="customers.csv", format="csv", columns=other)]  # fmt: skip
    return plan("lookup", files)


def test_lookup_finds_the_key_that_is_unique_in_the_second_file():
    many = Column(name="customer_id", kind="text")
    draft = lookup([Column(name="order_id", kind="text", unique=True), many],
                   [Column(name="customer_id ", kind="text", unique=True),
                    Column(name="city", kind="text")])  # fmt: skip
    assert params(draft, "lookup_columns") == {"key": "customer_id", "lookup_key": "customer_id "}
    assert draft.warnings == []
    errors = validate(draft.definition, REGISTRY).errors
    assert [(e.code, e.params["field"]) for e in errors] == [("PARAM_INVALID", "columns")]


def test_lookup_never_picks_a_key_that_repeats_in_the_second_file():
    repeats = Column(name="customer_id", kind="text")
    draft = lookup([repeats], [repeats])
    assert params(draft, "lookup_columns") == {}
    assert [w.code for w in draft.warnings] == ["KEY_NOT_FOUND"]


def test_a_broken_formula_is_refused_before_anyone_approves_it():
    definition = plan("calculate", [ORDERS]).definition

    def errors(formula):
        params = {"into": "total", "formula": formula}
        nodes = [n.model_copy(update={"params": params}) if n.id == "step" else n
                 for n in definition.nodes]  # fmt: skip
        found = validate(definition.model_copy(update={"nodes": nodes}), REGISTRY).errors
        return [(e.code, e.params) for e in found]

    assert errors("[amount] *") == [("PARAM_INVALID", {"field": "formula", "rule": "format"})]
    assert errors("[amount] * 1.14") == []
