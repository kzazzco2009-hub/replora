"""The real operations (P7.2): their contracts, and the handlers that run them.

Handlers turn port data into tables and reports, call the plain functions in `app.ops`, and add
`op@version` to every row's lineage (P7.4). The ids are the ones the TemplatePlanner uses.
"""

import json
from collections.abc import Callable
from typing import Any

from app.core.artifact_type import ArtifactType as T
from app.core.engine.executor import OperationError, Result
from app.core.engine.store import Data
from app.core.operations import OperationContract, Port
from app.core.registry import OperationRegistry
from app.core.validation import Issue
from app.ops import outputs
from app.ops.clean import clean_text
from app.ops.columns import merge_columns, select_columns, split_column
from app.ops.compare import compare
from app.ops.compute import compute_column
from app.ops.csv_adapter import parse_csv
from app.ops.document import Document, lines_of, table_of
from app.ops.docx_adapter import parse_docx
from app.ops.filter import filter_rows
from app.ops.formula import MAX_LENGTH
from app.ops.group import group_rows, pivot_table
from app.ops.json_adapter import parse_json
from app.ops.lookup import lookup_columns
from app.ops.normalize import normalize
from app.ops.ocr_adapter import ocr
from app.ops.order import dedupe_rows, sort_rows
from app.ops.pdf_adapter import parse_pdf
from app.ops.pptx_adapter import parse_pptx
from app.ops.presentation import Presentation, text_document
from app.ops.table import Table
from app.ops.txt_adapter import parse_txt
from app.ops.xls_adapter import parse_xls
from app.ops.xlsx_adapter import parse_xlsx
from app.ops.xml_adapter import parse_xml
from app.ops.zip_adapter import extract_member
from app.ops.zip_tables import append_zip_tables

TEXT, LIST = {"type": "string"}, {"type": "array", "items": {"type": "string"}}
COLUMN = {"type": "string", "x-replora-widget": "column"}  # the form offers the input's columns
# Several of them, ticked. Not map_columns: its source and target pair up by position.
COLUMNS = {"type": "array", "items": COLUMN}
LOOKUP_PORT = {"x-replora-port": "lookup"}  # pick from this port's columns, not every input's
AS_IS = "as_is"
FILTER_TESTS = ["equals", "not_equals", "contains", "not_contains", "starts_with", "ends_with",
                "one_of", "empty", "not_empty", "greater", "greater_or_equal", "less",
                "less_or_equal", "between"]  # fmt: skip


def _enum(*values: str) -> dict:
    return {"type": "string", "enum": list(values), "default": values[0]}


def _flag(default: bool) -> dict:
    return {"type": "boolean", "default": default}


def _contract(op_id, inputs, outputs_, required=(), **properties) -> OperationContract:
    return OperationContract(
        id=op_id, version=1, title_key=f"operations.{op_id}.title",
        inputs=[Port(name=n, artifact_type=t, required=r) for n, t, r in inputs],
        outputs=[Port(name=n, artifact_type=t, required=True) for n, t in outputs_],
        params_schema={"type": "object", "additionalProperties": False,
                       "required": list(required), "properties": properties},
    )  # fmt: skip


CONTRACTS = [
    _contract("extract_member", [("archive", T.RAW_FILE, True)], [("file", T.RAW_FILE)],
              ["path"], path=TEXT),
    _contract("parse_csv", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)]),
    _contract("parse_json", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)]),
    _contract("parse_txt", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)],
              mode={"type": "string", "enum": ["lines", "delimited"]},
              delimiter={"type": "string", "enum": [",", ";", "	", "|"]}),
    _contract("parse_xlsx", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)], sheet=TEXT),
    _contract("parse_xls", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)], sheet=TEXT),
    _contract("parse_xml", [("file", T.RAW_FILE, True)], [("table", T.TABULAR)],
              record_path={"type": "string", "pattern": r"^[^/]+(/[^/]+)*$"}),
    _contract("parse_pdf", [("file", T.RAW_FILE, True)], [("text", T.TEXT_DOCUMENT)]),
    _contract("parse_docx", [("file", T.RAW_FILE, True)], [("text", T.TEXT_DOCUMENT)]),
    _contract("document_table", [("text", T.TEXT_DOCUMENT, True)], [("table", T.TABULAR)],
              table={"type": "integer", "minimum": 1}),
    _contract("parse_pptx", [("file", T.RAW_FILE, True)], [("slides", T.PRESENTATION)],
              notes={"type": "boolean"}),
    _contract("presentation_text", [("slides", T.PRESENTATION, True)], [("text", T.TEXT_DOCUMENT)]),
    _contract("presentation_table", [("slides", T.PRESENTATION, True)], [("table", T.TABULAR)],
              slide={"type": "integer", "minimum": 1}, table={"type": "integer", "minimum": 1}),
    _contract("text_lines", [("text", T.TEXT_DOCUMENT, True)], [("table", T.TABULAR)]),
    _contract("ocr", [("file", T.RAW_FILE, True)], [("text", T.TEXT_DOCUMENT)],
              language=_enum("ar", "en")),
    _contract("normalize", [("table", T.TABULAR, True)], [("table", T.TABULAR)], key=COLUMN,
              key_case={"type": "string", "enum": ["upper", "lower", "as_is"]}, numbers=COLUMNS,
              dates=COLUMNS, date_order={"type": "string", "enum": ["DMY", "MDY"]}),
    _contract("map_columns", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["source", "target"], source=LIST, target=LIST),
    _contract("compare", [("left", T.TABULAR, True), ("right", T.TABULAR, True)],
              [("report", T.COMPARISON_REPORT)], ["key", "value"], key=COLUMN, value=COLUMN,
              tolerance={"type": "string", "pattern": r"^[0-9]+(\.[0-9]+)?$"}),
    _contract("report_csv", [("report", T.COMPARISON_REPORT, True)], [("file", T.OUTPUT_FILE)],
              encoding={"type": "string", "enum": ["utf-8-sig", "utf-8"]}),
    _contract("summary_json", [("report", T.COMPARISON_REPORT, True)], [("file", T.OUTPUT_FILE)]),
    _contract("bundle_zip", [("report", T.OUTPUT_FILE, True), ("summary", T.OUTPUT_FILE, True)],
              [("file", T.OUTPUT_FILE)]),
    _contract("append_rows", [(f"in_{k}", T.TABULAR, k < 2) for k in range(10)],
              [("table", T.TABULAR)]),
    _contract("export_csv", [("table", T.TABULAR, True)], [("file", T.OUTPUT_FILE)],
              encoding={"type": "string", "enum": ["utf-8-sig", "utf-8"]}),
    _contract("export_xlsx", [("table", T.TABULAR, True)], [("file", T.OUTPUT_FILE)]),
    _contract("select_columns", [("table", T.TABULAR, True)], [("table", T.TABULAR)], ["columns"],
              columns={**COLUMNS, "minItems": 1}, mode=_enum("keep", "drop")),
    _contract("clean_text", [("table", T.TABULAR, True)], [("table", T.TABULAR)], ["columns"],
              columns={**COLUMNS, "minItems": 1}, spaces=_flag(True), invisible=_flag(True),
              case=_enum(AS_IS, "upper", "lower"), digits=_enum(AS_IS, "latin"),
              arabic_marks=_flag(False), arabic_letters=_enum(AS_IS, "fold")),
    _contract("filter_rows", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["column", "test"],
              column=COLUMN, test={"type": "string", "enum": FILTER_TESTS}, value=TEXT, values=LIST,
              upper=TEXT, **{"as": _enum("text", "number", "date")}),
    _contract("sort_rows", [("table", T.TABULAR, True)], [("table", T.TABULAR)], ["by"],
              by={**COLUMNS, "minItems": 1}, descending=COLUMNS, numbers=COLUMNS, dates=COLUMNS),
    _contract("dedupe_rows", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              columns=COLUMNS, keep=_enum("first", "last"), match=_enum("loose", "exact")),
    _contract("split_column", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["column", "separator", "into"], column=COLUMN,
              separator={**TEXT, "minLength": 1, "maxLength": 10},
              into={**LIST, "minItems": 2, "maxItems": 10}, **{"from": _enum("start", "end")},
              keep_original=_flag(False)),
    _contract("merge_columns", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["columns", "into"], columns={**COLUMNS, "minItems": 2, "maxItems": 10}, into=TEXT,
              separator={**TEXT, "default": " ", "maxLength": 10}, skip_empty=_flag(True),
              keep_originals=_flag(False)),
    _contract("append_zip_tables", [("archive", T.RAW_FILE, True)], [("table", T.TABULAR)],
              pattern=TEXT, sheet=TEXT),
    _contract("lookup_columns", [("table", T.TABULAR, True), ("lookup", T.TABULAR, True)],
              [("table", T.TABULAR)], ["key", "columns"],
              key={**COLUMN, "x-replora-port": "table"}, lookup_key={**COLUMN, **LOOKUP_PORT},
              columns={**COLUMNS, "minItems": 1, **LOOKUP_PORT},
              match=_enum("exact", "ignore_case")),
    _contract("group_rows", [("table", T.TABULAR, True)], [("table", T.TABULAR)], ["by"],
              by={**COLUMNS, "minItems": 1, "maxItems": 3}, period_column=COLUMN,
              period=_enum("month", "day", "year"), count=_flag(True), sum=COLUMNS,
              average=COLUMNS, min=COLUMNS, max=COLUMNS),
    _contract("pivot_table", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["rows", "columns", "value"], rows=COLUMN, columns=COLUMN,
              period=_enum("none", "day", "month", "year"), value=COLUMN,
              function=_enum("sum", "count", "average", "min", "max")),
    _contract("compute_column", [("table", T.TABULAR, True)], [("table", T.TABULAR)],
              ["into", "formula"], into={**TEXT, "pattern": r"\S"},
              formula={**TEXT, "format": "formula", "maxLength": MAX_LENGTH}),
]  # fmt: skip
REGISTRY = OperationRegistry(CONTRACTS)

Handler = Callable[[dict[str, Data], dict[str, Any]], Result]


def _stamp(table: Table, op: str) -> Table:
    lineage = [{**row, "ops": [*row.get("ops", []), f"{op}@1"]} for row in table.lineage]
    return Table(table.columns, table.rows, lineage)


def _table(op: str, table: Table, warnings=()) -> Result:
    return Result({"table": _stamp(table, op).to_data()}, list(warnings), len(table.rows))


def _report(data: Data) -> dict[str, Any]:
    return json.loads(data.content)


def _extract(inputs, params) -> Result:
    archive = inputs["archive"]
    content, source = extract_member(archive.content, params["path"], archive.source)
    source = {**source, "ops": [*archive.source.get("ops", []), "extract_member@1"]}
    return Result({"file": Data(content, params["path"].rsplit(".", 1)[-1].lower(), source)})


def _parse(parse: Callable, op: str) -> Handler:
    def handle(inputs, params) -> Result:
        data = inputs["file"]
        source = {k: v for k, v in data.source.items() if k != "ops"}
        table, warnings = parse(data.content, source, **params)
        ops = data.source.get("ops", [])
        table = Table(
            table.columns, table.rows, [{**row, "ops": list(ops)} for row in table.lineage]
        )
        return _table(op, table, warnings)

    return handle


def _parse_document(parse: Callable, op: str, port: str) -> Handler:
    """A file to a document; its lineage gains `op@1` (P7.4)."""

    def handle(inputs, params) -> Result:
        data = inputs["file"]
        source = {k: v for k, v in data.source.items() if k != "ops"}
        document, warnings = parse(data.content, source, **params)
        document.source = {**source, "ops": [*data.source.get("ops", []), f"{op}@1"]}
        return Result({port: document.to_data()}, warnings)

    return handle


def _ocr(inputs, params) -> Result:
    """An image or a scanned PDF (the detected type is `Data.format`) to a document (P16.2)."""
    data = inputs["file"]
    source = {k: v for k, v in data.source.items() if k != "ops"}
    document, warnings = ocr(data.content, data.format, source, **params)
    document.source = {**source, "ops": [*data.source.get("ops", []), "ocr@1"]}
    return Result({"text": document.to_data()}, warnings)


def _document_table(inputs, params) -> Result:
    document = Document.from_data(inputs["text"])
    number, tables = params.get("table", 1), document.tables
    if number > len(tables):
        raise OperationError("TABLE_NOT_FOUND", table=number, tables=len(tables))
    table, warnings = table_of(tables[number - 1], {"table": number}, document.source)
    others = [Issue(code="TABLES_IGNORED", path="text", params={"count": len(tables) - 1})]
    return _table("document_table", table, [*(others if len(tables) > 1 else []), *warnings])


def _presentation_text(inputs, params) -> Result:
    document = text_document(Presentation.from_data(inputs["slides"]))
    document.source = {**document.source,
                       "ops": [*document.source.get("ops", []), "presentation_text@1"]}  # fmt: skip
    return Result({"text": document.to_data()})


def _presentation_table(inputs, params) -> Result:
    deck = Presentation.from_data(inputs["slides"])
    with_tables = [s for s in deck.slides if s["tables"]]
    number = params.get("slide", with_tables[0]["slide"] if with_tables else 1)
    slide = next((s for s in deck.slides if s["slide"] == number), {"tables": []})
    index = params.get("table", 1)
    if index > len(slide["tables"]):
        raise OperationError("TABLE_NOT_FOUND", slide=number, table=index,
                             tables=len(slide["tables"]))  # fmt: skip
    location = {"slide": number, "table": index}
    table, warnings = table_of(slide["tables"][index - 1], location, deck.source)
    others = sum(len(s["tables"]) for s in deck.slides) - 1
    ignored = [Issue(code="TABLES_IGNORED", path="slides", params={"count": others})]
    return _table("presentation_table", table, [*(ignored if others else []), *warnings])


def _normalize(inputs, params) -> Result:
    table = Table.from_data(inputs["table"])
    order = params.get("date_order")
    options = dict(params) | ({"date_orders": dict.fromkeys(params.get("dates", []), order)}
                              if order else {})  # fmt: skip
    try:
        normalized, warnings = normalize(table, options)
    except OperationError as error:
        if error.code != "COLUMN_MISSING":
            raise
        params_ = {"column": error.params["column"], "available": table.columns}
        drift = Issue(code="SCHEMA_DRIFT", path="params", params=params_)
        return Result({"table": table.to_data()}, [drift], len(table.rows))
    return _table("normalize", normalized, warnings)


def _map(inputs, params) -> Result:
    mapping = dict(zip(params["source"], params["target"], strict=True))
    return _table("map_columns", outputs.map_columns(Table.from_data(inputs["table"]),
                                                      {"mapping": mapping}))  # fmt: skip


def _select(inputs, params) -> Result:
    return _table("select_columns", select_columns(Table.from_data(inputs["table"]), params))


def _clean(inputs, params) -> Result:
    return _table("clean_text", *clean_text(Table.from_data(inputs["table"]), params))


def _filter(inputs, params) -> Result:
    return _table("filter_rows", *filter_rows(Table.from_data(inputs["table"]), params))


def _sort(inputs, params) -> Result:
    return _table("sort_rows", *sort_rows(Table.from_data(inputs["table"]), params))


def _dedupe(inputs, params) -> Result:
    return _table("dedupe_rows", dedupe_rows(Table.from_data(inputs["table"]), params))


def _split(inputs, params) -> Result:
    return _table("split_column", split_column(Table.from_data(inputs["table"]), params))


def _merge(inputs, params) -> Result:
    return _table("merge_columns", merge_columns(Table.from_data(inputs["table"]), params))


def _lookup(inputs, params) -> Result:
    table, lookup = Table.from_data(inputs["table"]), Table.from_data(inputs["lookup"])
    return _table("lookup_columns", *lookup_columns(table, lookup, params))


def _group(inputs, params) -> Result:
    return _table("group_rows", *group_rows(Table.from_data(inputs["table"]), params))


def _pivot(inputs, params) -> Result:
    return _table("pivot_table", *pivot_table(Table.from_data(inputs["table"]), params))


def _compute(inputs, params) -> Result:
    return _table("compute_column", *compute_column(Table.from_data(inputs["table"]), params))


def _append_zip(inputs, params) -> Result:
    archive = inputs["archive"]
    source = {k: v for k, v in archive.source.items() if k != "ops"}
    table, warnings = append_zip_tables(archive.content, source, params)
    ops = archive.source.get("ops", [])
    table = Table(table.columns, table.rows, [{**row, "ops": list(ops)} for row in table.lineage])
    return _table("append_zip_tables", table, warnings)


def _compare(inputs, params) -> Result:
    report, warnings = compare(Table.from_data(inputs["left"]), Table.from_data(inputs["right"]),
                               params)  # fmt: skip
    data = Data(json.dumps(report, ensure_ascii=False, sort_keys=True).encode(), "json")
    return Result({"report": data}, warnings)


def _append(inputs, params) -> Result:
    tables = [Table.from_data(inputs[port]) for port in sorted(inputs, key=lambda p: int(p[3:]))]
    columns = tables[0].columns
    if any(table.columns != columns for table in tables[1:]):
        raise OperationError("COLUMNS_DIFFER", columns=[table.columns for table in tables])
    merged = Table(
        columns, [r for t in tables for r in t.rows], [s for t in tables for s in t.lineage]
    )
    return _table("append_rows", merged)


def _export(inputs, params) -> Result:
    table = Table.from_data(inputs["table"])
    rows = [[outputs.escape_cell(cell) for cell in row] for row in [table.columns, *table.rows]]
    text = "".join(",".join(_quote(cell) for cell in row) + "\r\n" for row in rows)
    return Result({"file": Data(text.encode(params.get("encoding", "utf-8-sig")), "csv")})


def _export_xlsx(inputs, params) -> Result:
    from app.ops.xlsx_writer import removed_params, write_xlsx  # loads openpyxl (NFR-13)

    content, cleaned = write_xlsx(Table.from_data(inputs["table"]))
    warnings = [Issue(code="XLSX_CHARACTERS_REMOVED", path="table", params=removed_params(cleaned))]
    return Result({"file": Data(content, "xlsx")}, warnings if cleaned else [])


def _quote(cell: str) -> str:
    if any(ch in cell for ch in ',"\r\n'):
        return '"' + cell.replace('"', '""') + '"'
    return cell


def _report_csv(inputs, params) -> Result:
    return Result({"file": Data(outputs.report_csv(_report(inputs["report"]), params), "csv")})


def _summary(inputs, params) -> Result:
    return Result({"file": Data(outputs.summary_json(_report(inputs["report"]), params), "json")})


def _bundle(inputs, params) -> Result:
    files = {"comparison_report.csv": inputs["report"].content,
             "summary.json": inputs["summary"].content}  # fmt: skip
    return Result({"file": Data(outputs.bundle_zip(files), "zip")})


HANDLERS: dict[tuple[str, int], Handler] = {
    ("extract_member", 1): _extract,
    ("parse_csv", 1): _parse(parse_csv, "parse_csv"),
    ("parse_json", 1): _parse(parse_json, "parse_json"),
    ("parse_txt", 1): _parse(parse_txt, "parse_txt"),
    ("parse_xlsx", 1): _parse(parse_xlsx, "parse_xlsx"),
    ("parse_xls", 1): _parse(parse_xls, "parse_xls"),
    ("parse_xml", 1): _parse(parse_xml, "parse_xml"),
    ("parse_pdf", 1): _parse_document(parse_pdf, "parse_pdf", "text"),
    ("parse_docx", 1): _parse_document(parse_docx, "parse_docx", "text"),
    ("document_table", 1): _document_table,
    ("parse_pptx", 1): _parse_document(parse_pptx, "parse_pptx", "slides"),
    ("presentation_text", 1): _presentation_text,
    ("presentation_table", 1): _presentation_table,
    ("ocr", 1): _ocr,
    ("text_lines", 1): lambda inputs, params: _table(
        "text_lines", lines_of(Document.from_data(inputs["text"]))
    ),
    ("normalize", 1): _normalize,
    ("map_columns", 1): _map,
    ("compare", 1): _compare,
    ("report_csv", 1): _report_csv,
    ("summary_json", 1): _summary,
    ("bundle_zip", 1): _bundle,
    ("append_rows", 1): _append,
    ("export_csv", 1): _export,
    ("export_xlsx", 1): _export_xlsx,
    ("select_columns", 1): _select,
    ("clean_text", 1): _clean,
    ("filter_rows", 1): _filter,
    ("sort_rows", 1): _sort,
    ("dedupe_rows", 1): _dedupe,
    ("split_column", 1): _split,
    ("merge_columns", 1): _merge,
    ("lookup_columns", 1): _lookup,
    ("group_rows", 1): _group,
    ("pivot_table", 1): _pivot,
    ("compute_column", 1): _compute,
    ("append_zip_tables", 1): _append_zip,
}  # fmt: skip
