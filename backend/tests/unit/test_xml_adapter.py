"""P14.4 the XML adapter (T14.4, T14.5, S-38): records to rows, namespaces, depth, record path."""

import pytest

from app.core.engine.executor import OperationError
from app.core.engine.store import Data
from app.ops.registry import HANDLERS, REGISTRY
from app.ops.table import Table
from app.ops.xml_adapter import MAX_DEPTH, parse_xml

SOURCE = {"file": "orders.xml"}
ORDERS = (
    b'<?xml version="1.0" encoding="UTF-8"?>\n<orders>\n'
    b'  <order id="O-1"><amount>10.50</amount>'
    b"<customer><name>Salma</name><city>Riyadh</city></customer></order>\n"
    b'  <order id="O-2"><amount>7</amount>'
    b"<customer><name>Omar</name><city>Jeddah</city></customer></order>\n"
    b"</orders>"
)


def codes(warnings) -> dict:
    return {w.code: w.params for w in warnings}


def test_records_become_rows_with_attributes_and_dotted_nested_fields():
    table, warnings = parse_xml(ORDERS, SOURCE)

    assert table.columns == ["id", "amount", "customer.name", "customer.city"]
    assert table.rows == [["O-1", "10.50", "Salma", "Riyadh"], ["O-2", "7", "Omar", "Jeddah"]]
    assert table.lineage == [
        {"file": "orders.xml", "record": 1},
        {"file": "orders.xml", "record": 2},
    ]
    assert warnings == []


def test_a_leaf_with_attributes_keeps_its_text_and_its_attributes():
    table, _ = parse_xml(b'<r><o><amount currency="SAR">10</amount></o></r>', SOURCE)

    assert (table.columns, table.rows) == (["amount", "amount.currency"], [["10", "SAR"]])


def test_namespaces_are_dropped_to_local_names():
    data = (b'<o:orders xmlns:o="urn:orders" xmlns:p="urn:pay">'
            b'<o:order p:ref="P-1"><o:amount>5</o:amount></o:order></o:orders>')  # fmt: skip

    table, _ = parse_xml(data, SOURCE)

    assert (table.columns, table.rows) == (["ref", "amount"], [["P-1", "5"]])


def test_two_namespaces_with_one_local_name_fail():
    data = b'<r xmlns:a="urn:a" xmlns:b="urn:b"><x><a:id>1</a:id><b:id>2</b:id></x></r>'

    with pytest.raises(OperationError) as error:
        parse_xml(data, SOURCE)

    assert (error.value.code, error.value.params) == ("XML_DUPLICATE_FIELD", {"fields": ["id"]})


def test_a_record_path_selects_deeper_records():
    data = b"<export><meta><by>me</by></meta><orders><order><id>1</id></order></orders></export>"

    table, warnings = parse_xml(data, SOURCE, record_path="export/orders/order")

    assert (table.columns, table.rows, warnings) == (["id"], [["1"]], [])


@pytest.mark.parametrize("path", ["export/orders/missing", "other/orders/order"])
def test_a_record_path_that_matches_nothing_fails(path):
    data = b"<export><orders><order><id>1</id></order></orders></export>"

    with pytest.raises(OperationError) as error:
        parse_xml(data, SOURCE, record_path=path)

    assert (error.value.code, error.value.params) == (
        "XML_RECORD_PATH_NOT_FOUND", {"record_path": path},
    )  # fmt: skip


def test_by_default_the_most_common_child_is_the_record_and_the_rest_is_reported():
    data = b"<export><meta>x</meta><order><id>1</id></order><order><id>2</id></order></export>"

    table, warnings = parse_xml(data, SOURCE)

    assert table.rows == [["1"], ["2"]]
    assert codes(warnings) == {"XML_ELEMENTS_IGNORED": {"elements": ["meta"], "count": 1}}


def test_repeated_children_are_skipped_and_reported():
    data = b"<r><o><id>1</id><item>a</item><item>b</item></o><o><id>2</id></o></r>"

    table, warnings = parse_xml(data, SOURCE)

    assert (table.columns, table.rows) == (["id"], [["1"], ["2"]])
    assert codes(warnings) == {"XML_NESTED_SKIPPED": {"fields": ["item"]}}


def test_records_with_different_fields_are_padded_and_reported():
    data = b"<r><o><id>1</id><note>n</note></o><o><id>2</id><tag>t</tag></o></r>"

    table, warnings = parse_xml(data, SOURCE)

    assert table.columns == ["id", "note", "tag"]
    assert table.rows == [["1", "n", ""], ["2", "", "t"]]
    assert codes(warnings) == {"XML_FIELDS_MIXED": {"fields": ["note", "tag"]}}


def test_text_is_kept_exactly_and_arabic_and_utf16_read_the_same():
    data = "<r><o><name> سلمى </name><empty/></o></r>"

    for encoded in (data.encode(), data.encode("utf-16")):
        table, _ = parse_xml(encoded, SOURCE)
        assert (table.columns, table.rows) == (["name", "empty"], [[" سلمى ", ""]])


def nested(depth: int) -> bytes:
    return b"<r><o>" + b"<x>" * depth + b"1" + b"</x>" * depth + b"</o></r>"


def test_nesting_up_to_the_limit_is_read_and_deeper_fails():
    table, _ = parse_xml(nested(MAX_DEPTH - 2), SOURCE)
    with pytest.raises(OperationError) as error:
        parse_xml(nested(MAX_DEPTH - 1), SOURCE)

    assert table.rows == [["1"]]
    assert (error.value.code, error.value.params) == ("XML_TOO_DEEP", {"limit": MAX_DEPTH})


@pytest.mark.parametrize("payload", [
    b'<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><x><o>&b;</o></x>',
    b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x><o>&e;</o></x>',
    b'<!DOCTYPE x SYSTEM "http://example.com/x.dtd"><x><o/></x>',
    b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY % p SYSTEM "http://example.com/p">%p;]><x/>',
    b"<orders><order></orders>",
])  # fmt: skip
def test_unsafe_or_broken_xml_fails(payload):
    with pytest.raises(OperationError) as error:
        parse_xml(payload, SOURCE)

    assert error.value.code == "XML_INVALID"


@pytest.mark.parametrize("data", [b"<orders/>", b"<orders>  </orders>"])
def test_a_root_without_records_fails(data):
    with pytest.raises(OperationError) as error:
        parse_xml(data, SOURCE)

    assert error.value.code == "XML_NO_RECORDS"


def test_the_operation_is_registered_with_its_params():
    file = Data(ORDERS, "xml", {"file": "o.xml", "ops": []})

    result = HANDLERS["parse_xml", 1]({"file": file}, {"record_path": "orders/order"})

    assert set(REGISTRY.get("parse_xml", 1).params_schema["properties"]) == {"record_path"}
    assert Table.from_data(result.outputs["table"]).lineage[0] == {
        "file": "o.xml", "record": 1, "ops": ["parse_xml@1"],
    }  # fmt: skip
