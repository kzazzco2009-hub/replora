"""P12.1 and P12.4: the free-only OpenRouter client (T12.4, S-73, S-74)."""

import http.client
import io
import json
import logging
import urllib.error

import pytest
from pydantic import SecretStr

from app.config import Settings
from app.planner.openrouter import OpenRouter, PlannerFailed, client_of, read_until

KEY = "sk-or-secret"
GOOD = {"choices": [{"message": {"content": "{}"}}], "usage": {"total_tokens": 42}}


def http_error(code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://openrouter.ai", code, "no", {}, io.BytesIO(b""))


def fake(*answers):
    """A send that gives each answer in turn and keeps the requests it saw."""
    left, seen = list(answers), []

    def send(request):
        seen.append(request)
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return json.dumps(answer).encode()

    return send, seen


def complete(*answers):
    send, seen = fake(*answers)
    client = OpenRouter(SecretStr(KEY), "a/b:free", send)
    return client.complete([{"role": "user", "content": "hi"}], {"type": "object"}), seen


def test_it_sends_the_privacy_options_and_the_schema():
    done, [request] = complete(GOOD)

    body = json.loads(request.data)
    assert (done.text, done.tokens) == ("{}", 42)
    assert body["model"] == "a/b:free"
    assert body["provider"] == {"data_collection": "deny", "require_parameters": True}
    assert body["response_format"]["json_schema"]["schema"] == {"type": "object"}
    assert body["max_tokens"] == 8000
    assert request.get_header("Authorization") == f"Bearer {KEY}"


@pytest.mark.parametrize("model", ["a/b", "a/b:free ", "openrouter/free", ""])
def test_a_model_that_is_not_free_is_refused(model):
    with pytest.raises(ValueError, match=":free"):
        OpenRouter(SecretStr(KEY), model)


FAILURES = [TimeoutError(), http_error(500), http_error(429), urllib.error.URLError("down"),
            http.client.IncompleteRead(b"")]  # fmt: skip


@pytest.mark.parametrize("failure", FAILURES)
def test_one_retry_after_a_failure(failure):
    done, seen = complete(failure, GOOD)

    assert done.tokens == 42
    assert len(seen) == 2


@pytest.mark.parametrize("failure", FAILURES)
def test_two_failures_end_it_and_the_key_is_not_logged(failure, caplog):
    send, seen = fake(failure, failure)
    with caplog.at_level(logging.DEBUG), pytest.raises(PlannerFailed) as failed:
        OpenRouter(SecretStr(KEY), "a/b:free", send).complete([], {})

    assert len(seen) == 2
    assert KEY not in caplog.text + str(failed.value)


def test_a_client_error_is_not_retried():
    send, seen = fake(http_error(404))
    with pytest.raises(PlannerFailed):
        OpenRouter(SecretStr(KEY), "a/b:free", send).complete([], {})
    assert len(seen) == 1


@pytest.mark.parametrize("body", [{"error": {"code": 502}}, {"choices": []}, [], {"choices": [{}]},
                                  {"choices": [{"message": {"content": None}}]}])  # fmt: skip
def test_an_answer_without_text_fails(body):
    with pytest.raises(PlannerFailed):
        complete(body)


def test_missing_usage_is_estimated_so_it_still_counts():
    done, _ = complete({"choices": [{"message": {"content": "x" * 1000}}]})

    assert done.tokens >= 500


class Slow:
    """A provider that keeps the connection alive with a byte at a time."""

    def read1(self, size):
        return b" "


def test_a_slow_answer_stops_at_the_deadline():
    ticks = iter(range(100))
    with pytest.raises(TimeoutError):
        read_until(Slow(), deadline=20, clock=lambda: next(ticks))


def test_an_endless_answer_stops_at_the_size_cap():
    class Big:
        def read1(self, size):
            return b"x" * size

    with pytest.raises(PlannerFailed):
        read_until(Big(), deadline=1, clock=lambda: 0)


@pytest.mark.parametrize(("key", "model", "on"), [
    (KEY, "a/b:free", True), (KEY, "a/b", False), (KEY, None, False),
    (None, "a/b:free", False)])  # fmt: skip
def test_ai_is_off_without_a_key_and_a_free_model(key, model, on):
    settings = Settings(_env_file=None, openrouter_api_key=key, openrouter_model=model)

    assert (client_of(settings) is not None) is on
