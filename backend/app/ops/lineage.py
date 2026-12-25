"""Rows made from several source rows (operations v2 Step 2a): lookup, group and pivot.

A combined row keeps its first source as its own lineage, so every later step works on it as
before. `also` lists the other sources, up to `LISTED` in all, and `total` counts them all.
"""

from typing import Any

LISTED = 100


def sources_of(row: dict[str, Any]) -> tuple[list[dict[str, Any]], int]:
    """The row's listed sources and how many there really are."""
    own = {key: value for key, value in row.items() if key not in ("also", "total")}
    also = row.get("also", [])
    return [own, *also], row.get("total", 1 + len(also))


def combined(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """One lineage for a row made from `rows` (at least one)."""
    listed, total = [], 0
    for row in rows:
        total += row.get("total", 1 + len(row.get("also", [])))
        if len(listed) < LISTED:
            listed += sources_of(row)[0]
    ops = list(dict.fromkeys(op for source in listed for op in source.get("ops", [])))
    first, *others = listed[:LISTED]
    also = [{key: value for key, value in source.items() if key != "ops"} for source in others]
    return {**first, "ops": ops} | ({"also": also, "total": total} if also else {})
