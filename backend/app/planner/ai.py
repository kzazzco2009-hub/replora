"""The AIPlanner (P12.1, S-70): the AI's answer is untrusted until our own checks pass.

It writes nodes, edges and outputs only. The input contracts come from the files, and the limits
and review policy stay ours. An answer that isn't valid raises `PlannerFailed`.
"""

from typing import Annotated

from pydantic import Field, ValidationError

from app.core.artifact_type import ArtifactType
from app.core.draft import Explanation, WorkflowDraft
from app.core.model import ContractModel
from app.core.validator import validate
from app.core.workflow import (
    Edge,
    InputContract,
    Name,
    Node,
    OutputContract,
    PortRef,
    WorkflowDefinition,
)
from app.ops.registry import REGISTRY
from app.ops.shared import SharedFile
from app.planner.openrouter import PlannerFailed
from app.planner.prompt import build_messages

COLUMN_PARAMS = ("key", "value", "numbers", "dates", "source")


class AnswerInput(ContractModel):
    file: Annotated[int, Field(ge=0, description="Index in `files`")]
    name: Name
    targets: list[PortRef]


class Answer(ContractModel):
    nodes: list[Node]
    edges: list[Edge]
    inputs: list[AnswerInput]
    outputs: list[OutputContract]
    explanation: Annotated[str, Field(min_length=1, max_length=1000)]


def plan_with_ai(client, prompt: str, files: list[SharedFile], sizes: list[int],
                 locale: str) -> tuple[WorkflowDraft, int]:  # fmt: skip
    """A valid draft and the tokens it took."""
    messages = build_messages(prompt, files, REGISTRY.list(), locale)
    done = client.complete(messages, Answer.model_json_schema())
    try:
        answer = Answer.model_validate_json(done.text)
        definition = _definition(answer, files)
    except ValidationError:
        raise PlannerFailed("the answer doesn't match the schema", done.tokens) from None
    if definition is None or not _columns_known(definition, files):
        raise PlannerFailed("the answer uses unknown files or columns", done.tokens)
    if all(out.artifact_type is not ArtifactType.OUTPUT_FILE for out in definition.outputs):
        raise PlannerFailed("the plan gives no file", done.tokens)
    if not validate(definition, REGISTRY, sizes).valid:
        raise PlannerFailed("the plan isn't valid", done.tokens)
    draft = WorkflowDraft(definition=definition, explanation=Explanation(text=answer.explanation))
    return draft, done.tokens


def _definition(answer: Answer, files: list[SharedFile]) -> WorkflowDefinition | None:
    """The definition, with one input for each file in order; None when they don't match."""
    inputs = sorted(answer.inputs, key=lambda i: i.file)
    if [i.file for i in inputs] != list(range(len(files))):
        return None
    contracts = [
        InputContract(name=i.name, label=file.label, artifact_type=ArtifactType.RAW_FILE,
                      columns=[c.name for c in file.columns], targets=i.targets)
        for i, file in zip(inputs, files, strict=True)
    ]  # fmt: skip
    return WorkflowDefinition(nodes=answer.nodes, edges=answer.edges, inputs=contracts,
                              outputs=answer.outputs)  # fmt: skip


def _columns_known(definition: WorkflowDefinition, files: list[SharedFile]) -> bool:
    known = {column.name for file in files for column in file.columns}
    used: set[str] = set()
    for node in definition.nodes:
        known.update(_names(node, "target"))
        used.update(name for param in COLUMN_PARAMS for name in _names(node, param))
    return used <= known


def _names(node: Node, param: str) -> list[str]:
    value = node.params.get(param, [])
    return [str(v) for v in (value if isinstance(value, list) else [value])]
