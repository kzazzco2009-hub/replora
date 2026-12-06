"""A column mapping as a new workflow version (P13.3, docs/replay_design.md).

For each mapped input, a `map_columns` node renames the found columns back to the expected ones,
right after each node the input feeds. Edges and outputs that read that node's table now read the
new node, so every later step and its parameters stay as they were.
"""

from app.core.artifact_type import ArtifactType
from app.core.registry import OperationRegistry
from app.core.workflow import Edge, Node, PortRef, WorkflowDefinition


def remap(definition: WorkflowDefinition, mapping: dict[str, dict[str, str]],
          registry: OperationRegistry) -> WorkflowDefinition:  # fmt: skip
    """The next version: `mapping` is `{input: {expected: found}}`, already checked."""
    version = definition.workflow_version + 1
    result = definition.model_copy(update={"workflow_version": version})
    for contract in definition.inputs:
        renames = mapping.get(contract.name, {})
        for k, target in enumerate(contract.targets if renames else []):
            node_id = f"map_{contract.name}_v{version}" + (f"_{k}" if k else "")
            result = _insert(result, target.node_id, node_id, renames, registry)
    inputs = [c.model_copy(update={"columns": [mapping.get(c.name, {}).get(name, name)
                                               for name in c.columns]})
              for c in definition.inputs]  # fmt: skip
    return result.model_copy(update={"inputs": inputs})


def _insert(definition: WorkflowDefinition, after: str, node_id: str, renames: dict[str, str],
            registry: OperationRegistry) -> WorkflowDefinition:  # fmt: skip
    """`node_id` renames the table that node `after` gives; its readers now read `node_id`."""
    table = PortRef(node_id=after, port=_table_port(definition, after, registry))
    mapped = PortRef(node_id=node_id, port="table")
    node = Node(id=node_id, operation={"id": "map_columns", "version": 1},
                params={"source": list(renames.values()), "target": list(renames)})  # fmt: skip
    edges = [e.model_copy(update={"source": mapped}) if e.source == table else e
             for e in definition.edges]  # fmt: skip
    outputs = [o.model_copy(update={"source": mapped}) if o.source == table else o
               for o in definition.outputs]  # fmt: skip
    return definition.model_copy(update={
        "nodes": [*definition.nodes, node], "outputs": outputs,
        "edges": [*edges, Edge(source=table, target=PortRef(node_id=node_id, port="table"))],
    })  # fmt: skip


def _table_port(definition: WorkflowDefinition, node_id: str, registry: OperationRegistry) -> str:
    node = next(n for n in definition.nodes if n.id == node_id)
    contract = registry.get(node.operation.id, node.operation.version)
    return next(p.name for p in contract.outputs if p.artifact_type is ArtifactType.TABULAR)
