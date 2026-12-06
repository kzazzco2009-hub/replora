"""Replay drift (P13.2, docs/replay_design.md): the expected columns a new file lacks, and the
renames to offer in the mapping editor.

A suggestion is first a found column with the same name once case, spaces, `_` and `-` are
ignored, else the closest name (`difflib`, cutoff 0.6). A column the workflow already expects is
never offered, and each found column is offered once.
"""

import re
from difflib import get_close_matches

CUTOFF = 0.6


def missing_columns(expected: list[str], found: list[str]) -> list[str]:
    """The expected columns not in the file. Extra columns and another order are fine."""
    return [column for column in expected if column not in found]


def suggestions(missing: list[str], found: list[str], expected: list[str]) -> list[tuple[str, str]]:
    """`(expected, found)` pairs, at most one per missing column, in the order of `missing`."""
    free = [column for column in found if column not in expected]
    pairs = []
    for column in missing:
        names = {_normal(name): name for name in reversed(free)}
        match = names.get(_normal(column)) or _closest(column, names)
        if match is not None:
            pairs.append((column, match))
            free.remove(match)
    return pairs


def _closest(column: str, names: dict[str, str]) -> str | None:
    close = get_close_matches(_normal(column), list(names), n=1, cutoff=CUTOFF)
    return names[close[0]] if close else None


def _normal(name: str) -> str:
    return re.sub(r"[\s_-]+", "", name).casefold()
