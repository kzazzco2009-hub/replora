"""The TemplatePlanner (P3.9): deterministic templates filled from file metadata.

This is what MVP users get before the AI planner, and it stays the fallback afterwards. It never
guesses: when a column choice isn't clear, the draft leaves it out and carries a warning, so the
user picks it (and the validator reports the missing parameter).

Columns match when their names are equal after Unicode NFKC and trimming. Matching is
case-sensitive on purpose. Among the candidates, a name hint (`id`, `amount`, `رقم`, `المبلغ`, …)
can settle a tie; it never picks a column on its own.
"""

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

from app.core.artifact_type import ArtifactType
from app.core.draft import Explanation, WorkflowDraft
from app.core.model import ContractModel
from app.core.planner_codes import PlannerCode
from app.core.validation import Issue
from app.core.workflow import (
    Edge,
    InputContract,
    Label,
    Node,
    OutputContract,
    PortRef,
    WorkflowDefinition,
)

KEY_HINTS = frozenset({"id", "code", "no", "number", "ref", "رقم", "كود", "معرف", "الرقم"})
VALUE_HINTS = frozenset({"amount", "total", "value", "price", "sum", "مبلغ", "المبلغ", "قيمة",
                         "القيمة", "الإجمالي", "اجمالي", "المجموع"})  # fmt: skip
FileFormat = Literal["csv", "json", "txt", "xlsx", "xls", "xml", "pdf", "docx", "pptx", "png",
                     "jpg", "webp", "zip"]  # fmt: skip
DOCUMENTS = ("pdf", "docx", "pptx")
TABLE_CHAINS = {
    "csv": ("parse_csv",),
    "json": ("parse_json",),
    "txt": ("parse_txt",),
    "xlsx": ("parse_xlsx",),
    "xls": ("parse_xls",),
    "xml": ("parse_xml",),
    "docx": ("parse_docx", "document_table"),
    "pptx": ("parse_pptx", "presentation_table"),
    "zip": ("append_zip_tables",),
}
"""The operations that turn a file into a table, with default params (first visible sheet, auto
record path, lines, first table, every table member of a ZIP)."""
TEXT_CHAINS = {
    "pdf": ("parse_pdf", "text_lines"),
    "docx": ("parse_docx", "text_lines"),
    "pptx": ("parse_pptx", "presentation_text", "text_lines"),
}
"""A document's text as one row per page, paragraph or slide (formats_b_design.md decision 3)."""
SCAN_CHAIN = ("ocr", "text_lines")
"""An image or a scanned PDF as one row per line (ocr_design.md decision 7)."""
LINKS = {"parse_pdf": "text", "parse_docx": "text", "parse_pptx": "slides", "ocr": "text",
         "presentation_text": "text"}  # fmt: skip
"""The port that carries a chain step's output into the next step (same name on both sides)."""
INPUT_PORTS = {"append_zip_tables": "archive"}
"""The port a chain's first step reads the file on, when it isn't `file`."""


class Column(ContractModel):
    name: str
    kind: Literal["text", "number", "date"]
    unique: bool = False
    """Every non-empty value in the column is different."""


class FileFacts(ContractModel):
    """What the planner knows about one file: its name, format and columns. Never its rows."""

    label: Label
    format: FileFormat
    columns: list[Column]
    reads: Literal["table", "text", "scan"] = "table"
    """A DOCX or PPTX without tables, and a PDF with a text layer, is read as text lines; an
    image or a scanned PDF is read by OCR."""


@dataclass(frozen=True)
class TemplateSpec:
    id: str
    title_key: str
    description_key: str
    required_inputs: tuple[ArtifactType, ...]
    max_inputs: int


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
"""The templates that read one file, run one table operation and export (operations v2)."""
ISO_DATES = ("filter", "sort", "summarize", "pivot", "calculate")
"""The steps that read dates only as `YYYY-MM-DD`."""
TWO_FILES = (ArtifactType.RAW_FILE, ArtifactType.RAW_FILE)
TEMPLATES = {
    "reconcile": TemplateSpec("reconcile", "templates.reconcile.title",
                              "templates.reconcile.description", TWO_FILES, 2),
    "merge": TemplateSpec("merge", "templates.merge.title", "templates.merge.description",
                          TWO_FILES, 10),
    "lookup": TemplateSpec("lookup", "templates.lookup.title", "templates.lookup.description",
                           TWO_FILES, 2),
    **{name: TemplateSpec(name, f"templates.{name}.title", f"templates.{name}.description",
                          (ArtifactType.RAW_FILE,), 1) for name in STEPS},
    "extract_text": TemplateSpec("extract_text", "templates.extract_text.title",
                                 "templates.extract_text.description", (ArtifactType.RAW_FILE,), 1),
    "extract_table": TemplateSpec("extract_table", "templates.extract_table.title",
                                  "templates.extract_table.description",
                                  (ArtifactType.RAW_FILE,), 1),
    "read_scan": TemplateSpec("read_scan", "templates.read_scan.title",
                              "templates.read_scan.description", (ArtifactType.RAW_FILE,), 1),
}  # fmt: skip


def plan(template_id: str, files: list[FileFacts]) -> WorkflowDraft:
    """The draft for one template. The same files always give the same draft and plan_hash."""
    spec = TEMPLATES[template_id]
    low, high = len(spec.required_inputs), spec.max_inputs
    if not low <= len(files) <= high:
        count = f"{low}" if low == high else f"{low} to {high}"
        raise ValueError(f"{template_id} needs {count} files")
    if template_id == "merge":
        return _merge(files)
    if template_id == "lookup":
        return _lookup(*files)
    if template_id in STEPS:
        return _step(template_id, files[0])
    if template_id == "extract_text":
        if files[0].format not in DOCUMENTS:
            raise ValueError("extract_text needs a PDF, DOCX or PPTX file")
        return _export(files[0], TEXT_CHAINS[files[0].format], "plans.extract_text")
    if template_id == "read_scan":
        if files[0].reads != "scan":
            raise ValueError("read_scan needs an image or a scanned PDF")
        return _export(files[0], SCAN_CHAIN, "plans.read_scan")
    if template_id == "extract_table":
        return _export(files[0], _chain(files[0]), "plans.extract_table")
    return _reconcile(*files)


def _normal(name: str) -> str:
    return unicodedata.normalize("NFKC", name).strip()


def _hinted(name: str, hints: frozenset[str]) -> bool:
    return any(token in hints for token in re.split(r"[\W_]+", _normal(name).casefold()))


def _shared(left: FileFacts, right: FileFacts, kinds: set[str], unique: bool) -> list[str]:
    """Left-file names of the columns both files have, of those kinds (and unique in both)."""
    right_columns = {_normal(c.name): c for c in right.columns}
    found = []
    for column in left.columns:
        other = right_columns.get(_normal(column.name))
        if other is None or not {column.kind, other.kind} <= kinds:
            continue
        if not unique or (column.unique and other.unique):
            found.append(column.name)
    return found


def _choose(candidates: list[str], hints: frozenset[str], none: PlannerCode,
            ambiguous: PlannerCode, path: str) -> tuple[str | None, list[Issue]]:  # fmt: skip
    if len(candidates) > 1:
        candidates = [name for name in candidates if _hinted(name, hints)] or candidates
    if len(candidates) == 1:
        return candidates[0], []
    if not candidates:
        return None, [Issue(code=none, path=path)]
    return None, [Issue(code=ambiguous, path=path, params={"candidates": candidates})]


def _reconcile(left: FileFacts, right: FileFacts) -> WorkflowDraft:
    (left_nodes, left_edges), (right_nodes, right_edges) = (
        _read("left", left),
        _read("right", right),
    )
    at = f"nodes/{len(left_nodes) + len(right_nodes)}/params"
    key, warnings = _choose(_shared(left, right, {"text", "number"}, unique=True), KEY_HINTS,
                            PlannerCode.KEY_NOT_FOUND, PlannerCode.KEY_AMBIGUOUS,
                            f"{at}/key")  # fmt: skip
    numbers = [name for name in _shared(left, right, {"number"}, unique=False) if name != key]
    value, more = _choose(numbers, VALUE_HINTS, PlannerCode.VALUE_NOT_FOUND,
                          PlannerCode.VALUE_AMBIGUOUS, f"{at}/value")  # fmt: skip
    params = {name: chosen for name, chosen in (("key", key), ("value", value)) if chosen}
    definition = WorkflowDefinition(
        nodes=[*left_nodes, *right_nodes,
               Node(id="compare", operation={"id": "compare", "version": 1}, params=params),
               Node(id="report", operation={"id": "report_csv", "version": 1})],
        edges=[*left_edges, *right_edges, _edge("left", "table", "compare", "left"),
               _edge("right", "table", "compare", "right"),
               _edge("compare", "report", "report", "report")],
        inputs=[_input("left_file", left, _first("left", left)),
                _input("right_file", right, _first("right", right))],
        outputs=[OutputContract(name="report", artifact_type=ArtifactType.OUTPUT_FILE,
                                source=PortRef(node_id="report", port="file"))],
    )  # fmt: skip
    labels = {"left": left.label, "right": right.label}
    explanation = Explanation(key="plans.reconcile", params={**params, **labels})
    return WorkflowDraft(definition=definition, explanation=explanation, warnings=warnings + more)


def _merge(files: list[FileFacts]) -> WorkflowDraft:
    ids = [f"file_{index}" for index in range(len(files))]
    reads = [_read(node_id, facts) for node_id, facts in zip(ids, files, strict=True)]
    definition = WorkflowDefinition(
        nodes=[*(node for nodes, _ in reads for node in nodes),
               Node(id="merge", operation={"id": "append_rows", "version": 1}),
               Node(id="export", operation={"id": "export_csv", "version": 1})],
        edges=[*(edge for _, edges in reads for edge in edges),
               *(_edge(node_id, "table", "merge", f"in_{index}")
                 for index, node_id in enumerate(ids)),
               _edge("merge", "table", "export", "table")],
        inputs=[_input(node_id, facts, _first(node_id, facts))
                for node_id, facts in zip(ids, files, strict=True)],
        outputs=[OutputContract(name="merged", artifact_type=ArtifactType.OUTPUT_FILE,
                                source=PortRef(node_id="export", port="file"))],
    )  # fmt: skip
    explanation = Explanation(key="plans.merge", params={"files": len(files)})
    return WorkflowDraft(definition=definition, explanation=explanation,
                         warnings=_column_drift(files))  # fmt: skip


def _lookup(table: FileFacts, lookup: FileFacts) -> WorkflowDraft:
    """The second file's columns beside the first file's rows. The user picks which columns."""
    (nodes, edges), (more_nodes, more_edges) = _read("table", table), _read("lookup", lookup)
    unique = {_normal(c.name): c.name for c in lookup.columns if c.unique}
    shared = [n for n in _shared(table, lookup, {"text", "number"}, unique=False)
              if _normal(n) in unique]  # fmt: skip
    key, warnings = _choose(shared, KEY_HINTS, PlannerCode.KEY_NOT_FOUND,
                            PlannerCode.KEY_AMBIGUOUS,
                            f"nodes/{len(nodes) + len(more_nodes)}/params/key")  # fmt: skip
    params = {"key": key, "lookup_key": unique[_normal(key)]} if key else {}
    definition = WorkflowDefinition(
        nodes=[*nodes, *more_nodes,
               Node(id="step", operation={"id": "lookup_columns", "version": 1}, params=params),
               Node(id="export", operation={"id": "export_csv", "version": 1})],
        edges=[*edges, *more_edges, _edge("table", "table", "step", "table"),
               _edge("lookup", "table", "step", "lookup"),
               _edge("step", "table", "export", "table")],
        inputs=[_input("table_file", table, _first("table", table)),
                _input("lookup_file", lookup, _first("lookup", lookup))],
        outputs=[OutputContract(name="csv", artifact_type=ArtifactType.OUTPUT_FILE,
                                source=PortRef(node_id="export", port="file"))],
    )  # fmt: skip
    said = Explanation(key="plans.lookup", params={"left": table.label, "right": lookup.label})
    return WorkflowDraft(definition=definition, explanation=said, warnings=warnings)


def _column_drift(files: list[FileFacts]) -> list[Issue]:
    """A `COLUMNS_DIFFER` warning for each file whose columns aren't the first file's."""
    first = {_normal(c.name): c.name for c in files[0].columns}
    warnings = []
    for index, facts in enumerate(files[1:], start=1):
        names = {_normal(c.name): c.name for c in facts.columns}
        missing = [name for normal, name in first.items() if normal not in names]
        extra = [name for normal, name in names.items() if normal not in first]
        if missing or extra:
            params = {"file": facts.label, "missing": missing, "extra": extra}
            warnings.append(Issue(code=PlannerCode.COLUMNS_DIFFER, path=f"inputs/{index}",
                                  params=params))  # fmt: skip
    return warnings


def _export(facts: FileFacts, chain: tuple[str, ...], explanation: str) -> WorkflowDraft:
    """One file through `chain` to a CSV (`extract_text`, `extract_table`)."""
    nodes, edges = _read("file", facts, chain)
    definition = WorkflowDefinition(
        nodes=[*nodes, Node(id="export", operation={"id": "export_csv", "version": 1})],
        edges=[*edges, _edge("file", "table", "export", "table")],
        inputs=[_input("file", facts, _first("file", facts, chain))],
        outputs=[OutputContract(name="csv", artifact_type=ArtifactType.OUTPUT_FILE,
                                source=PortRef(node_id="export", port="file"))],
    )  # fmt: skip
    said = Explanation(key=explanation, params={"file": facts.label})
    return WorkflowDraft(definition=definition, explanation=said)


def _step(template_id: str, facts: FileFacts) -> WorkflowDraft:
    """One file through one table operation to a CSV. What only the user knows stays unset."""
    names = {kind: [c.name for c in facts.columns if c.kind == kind]
             for kind in ("text", "number", "date")}  # fmt: skip
    params = {}
    if template_id == "clean":
        params = {"columns": names["text"] or [c.name for c in facts.columns]}
    if template_id == "sort":
        read_as = {"numbers": names["number"], "dates": names["date"]}
        params = {key: columns for key, columns in read_as.items() if columns}
    nodes, edges = _read("file", facts)
    last = "file"
    if template_id in ISO_DATES and names["date"]:
        nodes.append(Node(id="dates", operation={"id": "normalize", "version": 1},
                          params={"dates": names["date"]}))  # fmt: skip
        edges.append(_edge(last, "table", "dates", "table"))
        last = "dates"
    definition = WorkflowDefinition(
        nodes=[*nodes,
               Node(id="step", operation={"id": STEPS[template_id], "version": 1}, params=params),
               Node(id="export", operation={"id": "export_csv", "version": 1})],
        edges=[*edges, _edge(last, "table", "step", "table"),
               _edge("step", "table", "export", "table")],
        inputs=[_input("file", facts, _first("file", facts))],
        outputs=[OutputContract(name="csv", artifact_type=ArtifactType.OUTPUT_FILE,
                                source=PortRef(node_id="export", port="file"))],
    )  # fmt: skip
    said = Explanation(key=f"plans.{template_id}", params={"file": facts.label})
    return WorkflowDraft(definition=definition, explanation=said)


def _chain(facts: FileFacts) -> tuple[str, ...]:
    if facts.reads == "scan":
        return SCAN_CHAIN
    return TEXT_CHAINS[facts.format] if facts.reads == "text" else TABLE_CHAINS[facts.format]


def _ids(node_id: str, chain: tuple[str, ...]) -> list[str]:
    """The last step is `node_id`, so edges to the table stay the same for every format."""
    return [*(f"{node_id}_{op}" for op in chain[:-1]), node_id]


def _first(node_id: str, facts: FileFacts, chain: tuple[str, ...] | None = None) -> PortRef:
    """Where the file goes in: the chain's first step, on its input port."""
    chain = chain or _chain(facts)
    return PortRef(node_id=_ids(node_id, chain)[0], port=INPUT_PORTS.get(chain[0], "file"))


def _read(node_id: str, facts: FileFacts,
          chain: tuple[str, ...] | None = None) -> tuple[list[Node], list[Edge]]:  # fmt: skip
    """The nodes that read one file into a table on `node_id`'s `table` port, and their edges."""
    chain = chain or _chain(facts)
    ids = _ids(node_id, chain)
    nodes = [
        Node(id=i, operation={"id": op, "version": 1}) for i, op in zip(ids, chain, strict=True)
    ]
    edges = [
        _edge(a, LINKS[op], b, LINKS[op]) for a, b, op in zip(ids, ids[1:], chain, strict=False)
    ]
    return nodes, edges


def _edge(source: str, out: str, target: str, port: str) -> Edge:
    return Edge(source=PortRef(node_id=source, port=out), target=PortRef(node_id=target, port=port))


def _input(name: str, facts: FileFacts, target: PortRef) -> InputContract:
    return InputContract(
        name=name, label=facts.label, artifact_type=ArtifactType.RAW_FILE,
        columns=[c.name for c in facts.columns], targets=[target],
    )  # fmt: skip
