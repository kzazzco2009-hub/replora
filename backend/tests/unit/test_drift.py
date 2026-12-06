"""Replay drift (P13.2): which expected columns are missing, and the likely renames to offer."""

from app.core.drift import missing_columns, suggestions


def test_extra_and_reordered_columns_are_no_drift():
    assert missing_columns(["order_id", "amount"], ["amount", "note", "order_id"]) == []


def test_a_renamed_column_is_missing():
    assert missing_columns(["order_id", "amount"], ["Order ID", "amount"]) == ["order_id"]


def test_the_same_name_up_to_case_spaces_and_dashes_comes_first():
    found = ["Order-Id", "order_ident", "amount"]

    assert suggestions(["order_id"], found, ["order_id", "amount"]) == [("order_id", "Order-Id")]


def test_otherwise_the_closest_name():
    assert suggestions(["amount"], ["amt", "amounts"], ["amount"]) == [("amount", "amounts")]


def test_no_suggestion_when_nothing_is_close():
    assert suggestions(["amount"], ["customer"], ["amount"]) == []


def test_an_expected_column_is_never_offered_and_each_found_column_once():
    found = ["order", "amount"]

    got = suggestions(["order_id", "order_no"], found, ["order_id", "order_no", "amount"])

    assert got == [("order_id", "order")]
