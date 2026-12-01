"""S‑53 request limits: a request body under `/api/` is at most 1 MiB. File uploads are exempt."""

from contextlib import suppress

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.problem import ProblemDetails, problem_response
from app.storage.local import ROUTE as STORAGE_ROUTE

MAX_BODY = 1024 * 1024


class BodyTooLarge(Exception):
    """Raised from `receive` once the streamed body passes the cap."""


class BodyCapMiddleware:
    """413 `BODY_TOO_LARGE` for a body over `MAX_BODY`.

    A declared `Content-Length` is refused before the route runs. A streamed body is refused as
    soon as its bytes pass the cap; whatever the route answers after that is dropped.

    Not FastAPI's `max_body_size`: for a declared over-size body, Starlette replaces every
    response with a `text/plain` 413, so the client would get no problem+json `code`.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        capped = path.startswith("/api/") and not path.startswith(STORAGE_ROUTE)
        if scope["type"] != "http" or not capped:
            await self.app(scope, receive, send)
            return
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > MAX_BODY:
            await _too_large(scope, receive, send)
            return
        received, started = 0, False

        async def counted() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY:
                raise BodyTooLarge
            return message

        async def unless_over(message: Message) -> None:
            nonlocal started
            if started or received <= MAX_BODY:  # a response already begun is never replaced
                started = True
                await send(message)

        with suppress(BodyTooLarge):
            await self.app(scope, counted, unless_over)
        if received > MAX_BODY and not started:
            await _too_large(scope, receive, send)


async def _too_large(scope: Scope, receive: Receive, send: Send) -> None:
    problem = ProblemDetails(status=413, code="BODY_TOO_LARGE", title="Request body too large")
    await problem_response(problem)(scope, receive, send)
