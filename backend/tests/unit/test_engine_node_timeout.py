"""S-13 node time limit: a node over `node_timeout_seconds` fails as NODE_TIMEOUT (T17.6)."""

from uuid import uuid4

from engine_samples import Spy, diamond, queued
from validator_samples import REGISTRY

from app.core.engine.executor import TransientError, execute
from app.core.engine.store import ArtifactStore
from app.core.run_issue_codes import RunIssueCode as R
from app.core.run_state import RunState

LIMIT = 120  # the default `node_timeout_seconds`


class Slow(Spy):
    """`pass`, but node `b` takes `seconds` on the fake timer, raising `error` if one is given."""

    def __init__(self, seconds: float, error: Exception | None = None) -> None:
        super().__init__()
        self.now, self.seconds, self.error = 0.0, seconds, error

    def __call__(self, inputs, params):
        if params["tag"] == "b":
            self.now += self.seconds
            if self.error:
                self.calls.append("b!")
                raise self.error
        return super().__call__(inputs, params)


def run_it(spy: Slow):
    store, sleeps = ArtifactStore(uuid4()), []
    result = execute(queued(diamond()), REGISTRY, {("pass", 1): spy}, store, inputs={},
                     sleep=sleeps.append, timer=lambda: spy.now)  # fmt: skip
    return result, store, sleeps


def test_a_node_over_its_time_limit_fails_and_keeps_no_output():
    result, _, _ = run_it(Slow(LIMIT + 1))

    failed = [i for i in result.issues if i.code == R.NODE_FAILED]
    assert [(i.node_id, i.params) for i in failed] == [
        ("b", {"error": "NODE_TIMEOUT", "attempts": 1, "seconds": LIMIT})
    ]
    assert ("b", "out") not in result.artifacts
    assert result.run.state is RunState.PARTIAL


def test_a_node_inside_its_time_limit_succeeds():
    result, _, _ = run_it(Slow(LIMIT - 1))

    assert result.issues == []
    assert result.run.state is RunState.SUCCEEDED


def test_a_transient_error_is_not_retried_once_the_time_is_used_up():
    spy = Slow(LIMIT + 1, error=TransientError("UPSTREAM_BUSY"))

    result, _, sleeps = run_it(spy)

    assert spy.calls.count("b!") == 1
    assert sleeps == []
    [failed] = [i for i in result.issues if i.code == R.NODE_FAILED]
    assert failed.params == {"error": "NODE_TIMEOUT", "attempts": 1, "seconds": LIMIT}
