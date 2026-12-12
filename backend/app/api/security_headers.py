"""S‑80, S‑82 and S‑66 (API part): the security headers on every response.

The API serves JSON and file downloads, never a page, so its CSP allows nothing and it can't be
framed. HSTS is ignored over plain HTTP (local development) and takes effect on Vercel's HTTPS.
The development-only `/docs` page (off in production, S‑84) has no CSP, so Swagger UI can load.
"""

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "DENY",
}
CSP = "default-src 'none'; frame-ancestors 'none'"
DOCS = "/docs"


class SecurityHeadersMiddleware:
    """Adds `HEADERS`, and `CSP` on everything but the development docs page."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.update(HEADERS)
                if scope["path"] != DOCS:
                    headers["Content-Security-Policy"] = CSP
            await send(message)

        await self.app(scope, receive, send_with_headers)
