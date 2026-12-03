"""S-16: read stored bytes only if they are still the ones that were recorded."""

import hashlib

from app.core.engine.executor import OperationError


def read_verified(storage, key: str, sha256: str) -> bytes:
    """The bytes at `key`. `FILE_INTEGRITY` when they are gone or not the recorded ones."""
    content = storage.open(key) if storage.exists(key) else None
    if content is None or hashlib.sha256(content).hexdigest() != sha256:
        raise OperationError("FILE_INTEGRITY")
    return content
