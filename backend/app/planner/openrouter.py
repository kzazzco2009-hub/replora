"""The OpenRouter client (P12.1, P12.4): free models only, and only providers that keep no data.

One answer has `TIMEOUT` seconds, then one retry. The deadline covers the whole body, because a
provider can keep a connection alive with a byte at a time. The key is never logged (S-74).
"""

import http.client
import json
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass

from pydantic import SecretStr

from app.config import Settings

URL = "https://openrouter.ai/api/v1/chat/completions"
TIMEOUT = 20
MAX_TOKENS = 8000
MAX_BYTES = 1024 * 1024
RETRIED = {429}


class PlannerFailed(Exception):
    """The AI gave no usable plan. `tokens` is what it used anyway."""

    def __init__(self, reason: str, tokens: int = 0) -> None:
        self.tokens = tokens
        super().__init__(reason)


@dataclass(frozen=True)
class Completion:
    text: str
    tokens: int


def read_until(response, deadline: float, clock: Callable[[], float] = time.monotonic) -> bytes:
    """The whole body, or `TimeoutError` at the deadline."""
    body = b""
    while chunk := response.read1(65536):
        body += chunk
        if clock() > deadline:
            raise TimeoutError
        if len(body) > MAX_BYTES:
            raise PlannerFailed("the answer is too large")
    return body


def _send(request: urllib.request.Request) -> bytes:
    deadline = time.monotonic() + TIMEOUT
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:  # noqa: S310 (https only)
        return read_until(response, deadline)


class OpenRouter:
    def __init__(self, key: SecretStr, model: str,
                 send: Callable[[urllib.request.Request], bytes] = _send) -> None:  # fmt: skip
        if not model.endswith(":free"):
            raise ValueError("OPENROUTER_MODEL must end in :free")
        self.key, self.model, self.send = key, model, send

    def complete(self, messages: list[dict], schema: dict) -> Completion:
        """The model's answer to `messages`, asked to match `schema`."""
        json_schema = {"name": "plan", "strict": False, "schema": schema}
        body = {
            "model": self.model,
            "messages": messages,
            "max_tokens": MAX_TOKENS,
            "provider": {"data_collection": "deny", "require_parameters": True},
            "response_format": {"type": "json_schema", "json_schema": json_schema},
        }
        raw = self._attempt(body) or self._attempt(body)
        if raw is None:
            raise PlannerFailed("the provider is unavailable")
        return _completion(raw)

    def _attempt(self, body: dict) -> bytes | None:
        """One call; None when it is worth a retry."""
        headers = {"Authorization": f"Bearer {self.key.get_secret_value()}",
                   "Content-Type": "application/json"}  # fmt: skip
        request = urllib.request.Request(  # noqa: S310 (https only)
            URL, data=json.dumps(body).encode(), headers=headers, method="POST"
        )
        try:
            return self.send(request)
        except urllib.error.HTTPError as error:
            if error.code in RETRIED or error.code >= 500:
                return None
            raise PlannerFailed(f"the provider answered {error.code}") from None
        except OSError, http.client.HTTPException:  # a timeout or a broken connection
            return None


def _completion(raw: bytes) -> Completion:
    try:
        answer = json.loads(raw)
        text = answer["choices"][0]["message"]["content"]
    except ValueError, LookupError, TypeError:
        raise PlannerFailed("the provider's answer has no text") from None
    if not isinstance(text, str):
        raise PlannerFailed("the provider's answer has no text")
    tokens = (answer.get("usage") or {}).get("total_tokens")
    return Completion(text, tokens if isinstance(tokens, int) else len(text) // 2)


def client_of(settings: Settings) -> OpenRouter | None:
    """The client, or None when AI is off: no key, or no free model."""
    key, model = settings.openrouter_api_key, settings.openrouter_model
    if key is None or model is None or not model.endswith(":free"):
        return None
    return OpenRouter(key, model)
