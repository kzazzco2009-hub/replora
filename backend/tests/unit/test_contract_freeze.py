"""P8.7: the committed HTTP contract is frozen as v1 (changes follow docs/api_contract.md §9)."""

import json

from app.config import REPO_ROOT
from app.main import API_VERSION


def test_the_committed_contract_is_v1():
    contract = json.loads((REPO_ROOT / "contracts/openapi.json").read_text(encoding="utf-8"))

    assert contract["info"]["version"] == API_VERSION == "1.0.0"
    assert all(path.startswith("/api/v1/") for path in contract["paths"])
