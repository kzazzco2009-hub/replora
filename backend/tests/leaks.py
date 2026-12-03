"""T8.8: an error response never shows a stack trace, SQL or a file path (S‑17, S‑51).

`conftest.py` runs `assert_no_leak` on every response with status >= 400 in the whole suite.
"""

import re

LEAK = re.compile(
    r"Traceback|File \"|\w\.py\b|site-packages|sqlalchemy|psycopg|sqlite3"
    r"|\bSELECT\b.+\bFROM\b|\bINSERT INTO\b|\bUPDATE\b.+\bSET\b|\bDELETE FROM\b"
    r"|[A-Za-z]:\\|/home/|/usr/|/var/|/tmp/"
)


def assert_no_leak(status: int, body: str) -> None:
    found = LEAK.search(body)
    assert found is None, f"{status} error body leaks {found.group()!r}: {body[:300]}"
