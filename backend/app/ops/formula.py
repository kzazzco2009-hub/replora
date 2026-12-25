"""The formula language of `compute_column` (operations v2 Step 2b; docs/ops_step2b_design.md).

Our own tokenizer and recursive-descent parser. Nothing here is Python code: a formula becomes a
tree of the closures below, so it can only read the row's cells and calculate. No `eval`, no
attribute access, no loops, no names outside `FUNCTIONS`. Size and depth are limited.

    [price] * 1.14        round(([price] - [cost]) / [price], 2)
    if(days([invoiced], [paid]) > 30, "late", "")

A value is a `Decimal`, a text, a truth value, or None when a cell it needs is empty.
"""

import decimal
import operator
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any, Literal

from app.core.registry import FORMATS
from app.ops.numbers import read_decimal

MAX_LENGTH, MAX_DEPTH = 500, 40
MATH = decimal.Context(prec=34, Emax=99, Emin=-99, rounding=decimal.ROUND_HALF_UP,
                       traps=[decimal.InvalidOperation, decimal.DivisionByZero,
                              decimal.Overflow])  # fmt: skip
TOKEN = re.compile(r"""\s*(?:(?P<number>[0-9]+(?:\.[0-9]+)?)
                       |(?P<column>\[(?:[^\[\]]|\[\[|\]\])+\](?!\]))
                       |(?P<text>"(?:[^"]|"")*")
                       |(?P<name>[A-Za-z]+)
                       |(?P<sign><=|>=|<>|[-+*/%(),=<>]))""", re.VERBOSE)  # fmt: skip
ISO = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
ORDER = {"<": operator.lt, "<=": operator.le, ">": operator.gt, ">=": operator.ge}
ARITHMETIC = {"+": MATH.add, "-": MATH.subtract, "*": MATH.multiply, "/": MATH.divide}
Kind = Literal["number", "text", "cell", "condition"]
Row = Mapping[str, str]


class FormulaError(ValueError):
    """The formula breaks the grammar; the position is where reading stopped."""

    def __init__(self, position: int) -> None:
        self.position = position
        super().__init__(f"formula stops making sense at {position}")


@dataclass
class Expression:
    kind: Kind
    value: Callable[[Row], Any]
    depth: int = 1
    literal: bool = False


@dataclass
class Formula:
    """A parsed formula: `value(row)`, and the columns it reads."""

    root: Expression
    columns: list[str] = field(default_factory=list)

    def value(self, row: Row) -> str:
        """The new cell. `ValueError` or `ArithmeticError` when a cell doesn't fit."""
        value = self.root.value(row)
        return "" if value is None else plain(value) if isinstance(value, Decimal) else value


def plain(value: Decimal) -> str:
    """Plain digits, at most 10 decimals, without trailing zeros."""
    if value.as_tuple().exponent < -10:
        value = value.quantize(Decimal(1).scaleb(-10), context=MATH)
    text = format(value, "f")
    text = text.rstrip("0").rstrip(".") if "." in text else text
    return "0" if text == "-0" else text


def parse(source: str) -> Formula:
    if len(source) > MAX_LENGTH:
        raise FormulaError(MAX_LENGTH)
    return _Parser(source).formula()


@FORMATS.checks("formula")
def is_formula(value: object) -> bool:
    """For the JSON Schema `format`; a value that isn't text breaks `type` instead."""
    if not isinstance(value, str):
        return True
    try:
        parse(value)
    except FormulaError:
        return False
    return True


class _Parser:
    def __init__(self, source: str) -> None:
        self.source, self.at, self.open = source, 0, 0
        self.columns: dict[str, None] = {}
        self._next()

    def formula(self) -> Formula:
        root = self._condition()
        if self.kind != "end" or root.kind == "condition":
            raise self._error()
        return Formula(root, list(self.columns))

    # --- tokens

    def _next(self) -> None:
        self.start = self.at
        if not self.source[self.at :].strip():
            self.kind, self.text = "end", ""
            return
        found = TOKEN.match(self.source, self.at)
        if found is None:
            raise self._error()
        self.kind, self.text, self.at = found.lastgroup, found[found.lastgroup], found.end()
        if self.kind == "name":
            self.text = self.text.lower()

    def _error(self) -> FormulaError:
        return FormulaError(self.start)

    def _take(self, *signs: str) -> str | None:
        """The current sign or word, if it is one of these; then moves on."""
        if self.kind not in ("sign", "name") or self.text not in signs:
            return None
        taken = self.text
        self._next()
        return taken

    def _expect(self, sign: str) -> None:
        if self._take(sign) is None:
            raise self._error()

    # --- grammar, loosest first

    def _condition(self) -> Expression:
        left = self._both()
        while self._take("or"):
            left = self._join(left, self._both(), stop=True)
        return left

    def _both(self) -> Expression:
        left = self._not()
        while self._take("and"):
            left = self._join(left, self._not(), stop=False)
        return left

    def _join(self, left: Expression, right: Expression, stop: bool) -> Expression:
        """`and` and `or` read the right side only when the left one doesn't settle it."""
        a, b = self._truth(left), self._truth(right)

        def value(row: Row) -> bool | None:
            first = a(row)
            if first is stop:
                return stop
            second = b(row)
            return stop if second is stop else None if first is None else second

        return self._node("condition", value, left, right)

    def _not(self) -> Expression:
        if self._take("not") is None:
            return self._comparison()
        inner = self._nested(self._not)
        truth = self._truth(inner)
        return self._node("condition", _present(operator.not_, truth), inner)

    def _comparison(self) -> Expression:
        left = self._sum()
        sign = self._take("=", "<>", *ORDER)
        if sign is None:
            return left
        right = self._sum()
        if sign in ORDER:  # always numbers: as text, 999 would be more than 1000
            value = _present(ORDER[sign], self._number(left), self._number(right))
        else:
            same = self._same(left, right)
            value = same if sign == "=" else _present(operator.not_, same)
        return self._node("condition", value, left, right)

    def _same(self, left: Expression, right: Expression) -> Callable[[Row], bool | None]:
        """Numbers when either side is a number, otherwise text without the spaces around it."""
        if "number" in (left.kind, right.kind):
            return _present(operator.eq, self._number(left), self._number(right))
        a, b = self._text(left), self._text(right)
        return lambda row: a(row).strip() == b(row).strip()

    def _sum(self) -> Expression:
        return self._chain(self._product, "+", "-")

    def _product(self) -> Expression:
        return self._chain(self._signed, "*", "/")

    def _chain(self, part: Callable[[], Expression], *signs: str) -> Expression:
        left = part()
        while sign := self._take(*signs):
            right = part()
            value = _present(ARITHMETIC[sign], self._number(left), self._number(right))
            left = self._node("number", value, left, right)
        return left

    def _signed(self) -> Expression:
        if self._take("-"):
            inner = self._nested(self._signed)
            return self._node("number", _present(MATH.minus, self._number(inner)), inner)
        inner = self._atom()
        if self._take("%"):
            hundredth = _present(lambda n: MATH.divide(n, Decimal(100)), self._number(inner))
            return self._node("number", hundredth, inner)
        return inner

    def _atom(self) -> Expression:
        kind, text = self.kind, self.text
        if kind == "number":
            self._next()
            number = Decimal(text)
            return Expression("number", lambda row: number, literal=True)
        if kind == "text":
            self._next()
            words = text[1:-1].replace('""', '"')
            return Expression("text", lambda row: words, literal=True)
        if kind == "column":
            self._next()
            name = text[1:-1].replace("[[", "[").replace("]]", "]")
            self.columns[name] = None
            return Expression("cell", lambda row: row[name])
        if self._take("("):
            inner = self._nested(self._condition)
            self._expect(")")
            return inner
        if kind == "name" and text in FUNCTIONS:
            self._next()
            self._expect("(")
            arguments = [self._nested(self._condition)]
            while self._take(","):
                arguments.append(self._nested(self._condition))
            made = FUNCTIONS[text](self, arguments)
            self._expect(")")
            return made
        raise self._error()

    # --- limits and types

    def _nested(self, part: Callable[[], Expression]) -> Expression:
        """One level deeper, so `((((…` can't use up the stack."""
        self.open += 1
        if self.open > MAX_DEPTH:
            raise self._error()
        inner = part()
        self.open -= 1
        return inner

    def _node(self, kind: Kind, value: Callable, *parts: Expression) -> Expression:
        depth = 1 + max(part.depth for part in parts)
        if depth > MAX_DEPTH:
            raise self._error()
        return Expression(kind, value, depth)

    def _number(self, part: Expression) -> Callable[[Row], Decimal | None]:
        if part.kind == "number":
            return part.value
        if part.kind == "cell":
            return lambda row: _cell_number(part.value(row))
        raise self._error()

    def _text(self, part: Expression) -> Callable[[Row], str]:
        if part.kind in ("text", "cell"):
            return part.value
        raise self._error()

    def _truth(self, part: Expression) -> Callable[[Row], bool | None]:
        if part.kind == "condition":
            return part.value
        raise self._error()

    # --- functions

    def _round(self, arguments: list[Expression]) -> Expression:
        number, places = self._exactly(2, arguments)
        digits = places.value({}) if places.literal and places.kind == "number" else None
        if digits not in range(11):
            raise self._error()
        step = Decimal(1).scaleb(-int(digits))
        rounded = _present(lambda n: n.quantize(step, context=MATH), self._number(number))
        return self._node("number", rounded, number)

    def _abs(self, arguments: list[Expression]) -> Expression:
        [number] = self._exactly(1, arguments)
        return self._node("number", _present(MATH.abs, self._number(number)), number)

    def _days(self, arguments: list[Expression]) -> Expression:
        """Days from the first date to the second; dates are ISO, as in `filter_rows`."""
        first, last = self._exactly(2, arguments)
        a, b = self._text(first), self._text(last)
        value = _present(lambda x, y: Decimal((y - x).days), lambda row: _date(a(row)),
                         lambda row: _date(b(row)))  # fmt: skip
        return self._node("number", value, first, last)

    def _if(self, arguments: list[Expression]) -> Expression:
        test, yes, no = self._exactly(3, arguments)
        truth, kinds = self._truth(test), {yes.kind, no.kind}
        if "condition" in kinds or kinds == {"number", "text"}:
            raise self._error()
        kind = "number" if "number" in kinds else "text" if "text" in kinds else "cell"
        read = self._number if kind == "number" else self._text
        a, b = read(yes), read(no)

        def value(row: Row) -> Any:
            found = truth(row)
            return None if found is None else a(row) if found else b(row)

        # A missing answer reads as empty text wherever text is expected.
        shown = value if kind == "number" else lambda row: value(row) or ""
        return self._node(kind, shown, test, yes, no)

    def _exactly(self, count: int, arguments: list[Expression]) -> list[Expression]:
        if len(arguments) != count:
            raise self._error()
        return arguments


FUNCTIONS = {"round": _Parser._round, "abs": _Parser._abs, "days": _Parser._days,
             "if": _Parser._if}  # fmt: skip


def _present(function: Callable, *parts: Callable[[Row], Any]) -> Callable[[Row], Any]:
    """`function` of the parts, or None as soon as one of them is missing."""

    def value(row: Row) -> Any:
        values = [part(row) for part in parts]
        return None if None in values else function(*values)

    return value


def _cell_number(cell: str) -> Decimal | None:
    """A number with more digits than we calculate with is refused, never rounded in silence."""
    number = read_decimal(cell)
    if number is not None and len(number.as_tuple().digits) > MATH.prec:
        raise ValueError("too many digits")
    return number


def _date(cell: str) -> date | None:
    if not cell.strip():
        return None
    if not ISO.fullmatch(cell.strip()):
        raise ValueError("not an ISO date")
    return date.fromisoformat(cell.strip())
