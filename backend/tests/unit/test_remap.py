"""P13.3: a column mapping inserts `map_columns` after the parser of each mapped input."""

from uuid import uuid4

from app.core.planner.template import Column, FileFacts, plan
from app.core.remap import remap
from app.core.validator import validate
from app.ops.registry import REGISTRY


def saved():
    columns = [Column(name="order_id", kind="text", unique=True),
               Column(name="amount", kind="number")]  # fmt: skip
    files = [FileFacts(label=name, format="csv", columns=columns)
             for name in ("orders.csv", "payments.csv")]  # fmt: skip
    drafted = plan("reconcile", files)
    return drafted.definition.model_copy(update={"workflow_id": uuid4(), "workflow_version": 1})


def test_the_mapped_input_is_renamed_before_any_other_step():
    before = saved()

    after = remap(before, {"left_file": {"order_id": "Order ID"}}, REGISTRY)

    node = next(n for n in after.nodes if n.id == "map_left_file_v2")
    assert node.operation.id == "map_columns"
    assert node.params == {"source": ["Order ID"], "target": ["order_id"]}
    edges = {(e.source.node_id, e.source.port, e.target.node_id, e.target.port)
             for e in after.edges}  # fmt: skip
    assert ("left", "table", "map_left_file_v2", "table") in edges
    assert ("map_left_file_v2", "table", "compare", "left") in edges
    assert ("left", "table", "compare", "left") not in edges
    assert after.inputs[0].columns == ["Order ID", "amount"]
    assert after.inputs[1] == before.inputs[1]
    assert (after.workflow_id, after.workflow_version) == (before.workflow_id, 2)
    assert validate(after, REGISTRY).valid


def test_a_second_mapping_goes_before_the_first():
    v2 = remap(saved(), {"left_file": {"order_id": "Order ID"}}, REGISTRY)

    v3 = remap(v2, {"left_file": {"Order ID": "OrderID"}}, REGISTRY)

    edges = {(e.source.node_id, e.target.node_id) for e in v3.edges}
    assert {("left", "map_left_file_v3"), ("map_left_file_v3", "map_left_file_v2")} <= edges
    assert v3.inputs[0].columns == ["OrderID", "amount"]
    assert validate(v3, REGISTRY).valid
