"""The XML adapter (P14.4, S-38): repeated records to a `Table`, every loss reported.

`defusedxml` parses with DTDs, entities and external references forbidden, so XXE and entity
expansion can't happen. Names are local (namespaces dropped). A record's attributes and leaf
elements become columns; nested elements flatten to dotted names (`customer.city`), as in JSON.
Repeated child elements (lists) are skipped and reported. `record_path` names the records from
the root (`orders/order`); by default they are the root's most common child.
"""

from collections import Counter
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from app.core.engine.executor import OperationError
from app.core.validation import Issue
from app.ops.csv_adapter import decode
from app.ops.table import Table, within_cap

MAX_DEPTH = 100


def parse_xml(data: bytes, source: dict[str, Any],
              record_path: str | None = None) -> tuple[Table, list[Issue]]:  # fmt: skip
    within_cap(data.count(b"<") // 4, 1)  # a cell has at most 4 tags; the tree would cost GiBs
    root = _root(data)
    records, ignored = _records(root, record_path)
    skipped: list[str] = []
    within_cap(len(records), 1)
    rows = [_fields(record, "", {}, skipped) for record in records]
    columns = list(dict.fromkeys(name for row in rows for name in row))
    within_cap(len(rows), len(columns))
    mixed = [name for name in columns if any(name not in row for row in rows)]
    table = Table(columns, [[row.get(name, "") for name in columns] for row in rows],
                  [{**source, "record": n} for n in range(1, len(rows) + 1)])  # fmt: skip
    found = {
        "XML_ELEMENTS_IGNORED": ignored and {"elements": sorted(set(ignored), key=ignored.index),
                                             "count": len(ignored)},
        "XML_NESTED_SKIPPED": skipped and {"fields": list(dict.fromkeys(skipped))},
        "XML_FIELDS_MIXED": mixed and {"fields": mixed},
    }  # fmt: skip
    return table, [Issue(code=code, path="file", params=params) for code, params in found.items()
                   if params]  # fmt: skip


def _root(data: bytes) -> Element:
    try:
        root = fromstring(decode(data), forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except (DefusedXmlException, ParseError) as error:
        raise OperationError("XML_INVALID") from error
    stack = [(root, 1)]
    while stack:
        element, depth = stack.pop()
        if depth > MAX_DEPTH:
            raise OperationError("XML_TOO_DEEP", limit=MAX_DEPTH)
        stack.extend((child, depth + 1) for child in element)
    return root


def _local(name: str) -> str:
    return name.rsplit("}", 1)[-1]


def _records(root: Element, path: str | None) -> tuple[list[Element], list[str]]:
    """The records, and the local names of the root's other children (ignored ones)."""
    if path:
        first, *rest = path.split("/")
        nodes = [root] if _local(root.tag) == first else []
        for part in rest:
            nodes = [child for node in nodes for child in node if _local(child.tag) == part]
        if not nodes:
            raise OperationError("XML_RECORD_PATH_NOT_FOUND", record_path=path)
        return nodes, []
    names = [_local(child.tag) for child in root]
    if not names:
        raise OperationError("XML_NO_RECORDS")
    record = Counter(names).most_common(1)[0][0]
    return ([child for child in root if _local(child.tag) == record],
            [name for name in names if name != record])  # fmt: skip


def _fields(element: Element, prefix: str, out: dict[str, str], skipped: list[str]) -> dict:
    for key, value in element.attrib.items():
        _add(out, prefix + _local(key), value)
    counts = Counter(child.tag for child in element)
    for child in element:
        name = prefix + _local(child.tag)
        if counts[child.tag] > 1:
            skipped.append(name)
            continue
        if not len(child):
            _add(out, name, child.text or "")
        _fields(child, name + ".", out, skipped)
    return out


def _add(out: dict[str, str], name: str, value: str) -> None:
    if name in out:
        raise OperationError("XML_DUPLICATE_FIELD", fields=[name])
    out[name] = value
