"""P12.1 and T12.1: an AI answer becomes a draft only when it is valid (S-70)."""

import copy
import json

import pytest

from app.ops.shared import shared_file
from app.planner.ai import plan_with_ai
from app.planner.openrouter import Completion, PlannerFailed

FILES = [shared_file("a.csv", "csv", b"id,amount\nx,1\n", False),
         shared_file("b.csv", "csv", b"id,amount\nx,2\n", False)]  # fmt: skip


def node(id_, op, **params):
    return {"id": id_, "operation": {"id": op, "version": 1}, "params": params}


def edge(a, out, b, port):
    return {"source": {"node_id": a, "port": out}, "target": {"node_id": b, "port": port}}


GOOD = {
    "nodes": [node("left", "parse_csv"), node("right", "parse_csv"),
              node("compare", "compare", key="id", value="amount"), node("report", "report_csv")],
    "edges": [edge("left", "table", "compare", "left"), edge("right", "table", "compare", "right"),
              edge("compare", "report", "report", "report")],
    "inputs": [{"file": 1, "name": "second", "targets": [{"node_id": "right", "port": "file"}]},
               {"file": 0, "name": "first", "targets": [{"node_id": "left", "port": "file"}]}],
    "outputs": [{"name": "report", "artifact_type": "OutputFile",
                 "source": {"node_id": "report", "port": "file"}}],
    "explanation": "It compares the files.",
}  # fmt: skip


class Client:
    def __init__(self, text):
        self.text = text

    def complete(self, messages, schema):
        return Completion(self.text, 42)


def planned(answer):
    text = answer if isinstance(answer, str) else json.dumps(answer)
    return plan_with_ai(Client(text), "compare", FILES, [10, 10], "en")


def changed(edit):
    answer = copy.deepcopy(GOOD)
    edit(answer)
    return answer


def test_a_good_answer_is_a_draft_with_our_own_input_contracts():
    draft, tokens = planned(GOOD)

    assert tokens == 42
    assert draft.explanation.text == "It compares the files."
    first, second = draft.definition.inputs
    assert (first.name, first.label, first.columns) == ("first", "a.csv", ["id", "amount"])
    assert (second.name, second.label) == ("second", "b.csv")


REPORT_ONLY = {"name": "report", "artifact_type": "ComparisonReport",
               "source": {"node_id": "compare", "port": "report"}}  # fmt: skip
BAD = {
    "not json": "sorry, I can't",
    "a list": "[]",
    "an unknown operation": changed(lambda a: a["nodes"][3]["operation"].update(id="run_python")),
    "an unknown column": changed(lambda a: a["nodes"][2]["params"].update(key="nope")),
    "a missing parameter": changed(lambda a: a["nodes"][2]["params"].pop("key")),
    "a file that isn't there": changed(lambda a: a["inputs"][0].update(file=7)),
    "a file used twice": changed(lambda a: a["inputs"][0].update(file=0)),
    "a file left out": changed(lambda a: a["inputs"].pop()),
    "its own review policy": changed(lambda a: a.update(review_policy={"on_warning": "continue"})),
    "an approval": changed(lambda a: a.update(approved=True)),
    "an empty explanation": changed(lambda a: a.update(explanation="")),
    "no outputs": changed(lambda a: a.update(outputs=[])),
    "no output file": changed(lambda a: a.update(outputs=[REPORT_ONLY])),
}


@pytest.mark.parametrize("answer", BAD.values(), ids=BAD.keys())
def test_a_bad_answer_fails_and_its_tokens_still_count(answer):
    with pytest.raises(PlannerFailed) as failed:
        planned(answer)
    assert failed.value.tokens == 42


def test_a_column_made_by_map_columns_is_known():
    def rename(answer):
        answer["nodes"].append(node("map", "map_columns", source=["id"], target=["key"]))
        answer["nodes"].append(node("map2", "map_columns", source=["id"], target=["key"]))
        answer["edges"][0:2] = [edge("left", "table", "map", "table"),
                                edge("right", "table", "map2", "table"),
                                edge("map", "table", "compare", "left"),
                                edge("map2", "table", "compare", "right")]  # fmt: skip
        answer["nodes"][2]["params"]["key"] = "key"

    draft, _ = planned(changed(rename))
    assert len(draft.definition.nodes) == 6
