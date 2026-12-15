"""P18.5: an output over the workflow's `max_file_size` fails its node as OUTPUT_TOO_LARGE.

Supabase's bucket refuses an object over the upload limit (`BUCKET_SETTINGS`), so the engine
stops before storing it, with a code the UI can explain, instead of a failed write.
"""

from uuid import uuid4

from engine_samples import Spy, diamond, queued
from validator_samples import REGISTRY

from app.core.engine.executor import execute
from app.core.engine.store import ArtifactStore
from app.core.run_issue_codes import RunIssueCode as R
from app.core.run_state import RunState
from app.core.workflow import ResourcePolicy


def run_with_limit(limit: int):
    """`a` writes `a()` (3 bytes), `b` and `c` 6 bytes each, and `d` `d(b(a())c(a()))` (15)."""
    store = ArtifactStore(uuid4())
    defn = diamond(resource_policy=ResourcePolicy(max_file_size=limit))
    result = execute(queued(defn), REGISTRY, {("pass", 1): Spy()}, store, inputs={})
    return result


def test_an_output_over_the_limit_fails_its_node_and_is_not_stored():
    result = run_with_limit(5)

    failed = sorted((i.node_id, i.params) for i in result.issues if i.code == R.NODE_FAILED)
    assert failed == [
        ("b", {"error": "OUTPUT_TOO_LARGE", "attempts": 1, "limit": 5, "size": 6}),
        ("c", {"error": "OUTPUT_TOO_LARGE", "attempts": 1, "limit": 5, "size": 6}),
    ]
    assert ("b", "out") not in result.artifacts and ("c", "out") not in result.artifacts
    assert result.run.state is RunState.PARTIAL


def test_an_output_at_the_limit_is_stored():
    result = run_with_limit(15)

    assert result.issues == []
    assert result.run.state is RunState.SUCCEEDED
