"""P8.5 Caching for API GETs: `Cache-Control`, `ETag`, and 304 on a matching `If-None-Match`."""

import hashlib

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

PRIVATE = "private, no-cache"


def etag_of(body: bytes) -> str:
    """A strong validator for exactly these bytes."""
    return f'"{hashlib.sha256(body).hexdigest()[:32]}"'


def matches(if_none_match: str, etag: str) -> bool:
    """RFC 9110 weak comparison: `*`, or any listed tag equal to ours once `W/` is dropped."""
    tags = {tag.strip().removeprefix("W/") for tag in if_none_match.split(",")}
    return "*" in tags or etag.removeprefix("W/") in tags


class ConditionalGetMiddleware:
    """For every GET under `/api/`:

    - `Cache-Control` defaults to `private, no-cache` (a route may set its own, e.g. the registry);
    - a 200 JSON body gets an `ETag`: the route's own if it set one, else a hash of the body;
    - a request whose `If-None-Match` matches that tag gets 304 with no body.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        api_get = scope["type"] == "http" and scope["method"] == "GET"
        if not api_get or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        if_none_match = Headers(scope=scope).get("if-none-match")
        start: Message = {}
        body = bytearray()

        async def respond(message: Message) -> None:
            nonlocal start
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("cache-control", PRIVATE)
                if message["status"] != 200 or "json" not in headers.get("content-type", ""):
                    await send(message)
                else:
                    start = message
                return
            if not start:
                await send(message)
                return
            body.extend(message.get("body", b""))
            if not message.get("more_body"):
                await send_tagged(start, bytes(body), if_none_match, send)

        await self.app(scope, receive, respond)


async def send_tagged(start: Message, body: bytes, if_none_match: str | None, send: Send) -> None:
    """Send the buffered 200 with its `ETag`, or a bodiless 304 when the client already has it."""
    headers = MutableHeaders(scope=start)
    etag = headers.setdefault("etag", etag_of(body))
    if if_none_match and matches(if_none_match, etag):
        del headers["content-type"]
        del headers["content-length"]
        start["status"], body = 304, b""
    await send(start)
    await send({"type": "http.response.body", "body": body})
