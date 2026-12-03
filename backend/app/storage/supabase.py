"""Supabase Storage (P8.8 spike; Phase 18): the same interface as `LocalStorage`.

The browser uploads and downloads with Supabase's own signed URLs (no bytes pass through the
API). The server reads and writes with the secret key. Keys are `workspace_id/file_id` (S‑33).
"""

import json
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from urllib.parse import quote

from app.storage.local import DOWNLOAD_TTL, Upload

UPLOAD_TTL = timedelta(hours=2)
"""Supabase's signed upload URLs last 2 hours and can't be shortened (local ones: 10 minutes)."""


class SupabaseStorage:
    def __init__(self, url: str, secret_key: str, bucket: str) -> None:
        if not url.startswith("https://"):
            raise ValueError("SUPABASE_URL must be an https:// URL")
        self.base, self.bucket = f"{url.rstrip('/')}/storage/v1", bucket
        self.headers = {"apikey": secret_key}
        if secret_key.startswith("eyJ"):  # a legacy service_role JWT goes in Authorization too
            self.headers["Authorization"] = f"Bearer {secret_key}"

    def _call(self, method: str, path: str, body: bytes | None = None, **headers: str) -> bytes:
        request = urllib.request.Request(  # noqa: S310 (https only, checked in __init__)
            self.base + path, data=body, method=method, headers=self.headers | headers
        )
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310 (https only)
            return response.read()

    def _json(self, method: str, path: str, payload: dict) -> dict:
        body = json.dumps(payload).encode()
        return json.loads(self._call(method, path, body, **{"Content-Type": "application/json"}))

    def _object(self, key: str) -> str:
        return f"/object/{self.bucket}/{quote(key)}"

    def create_upload_url(self, key: str, size: int, now: datetime) -> Upload:
        """A single-use signed PUT straight to Supabase (it refuses a second upload to a key)."""
        signed = self._json("POST", f"/object/upload/sign/{self.bucket}/{quote(key)}", {})
        headers = {"Content-Type": "application/octet-stream"}
        return Upload(url=self.base + signed["url"], method="PUT", headers=headers,
                      expires_at=now + UPLOAD_TTL)  # fmt: skip

    def signed_download_url(self, key: str, filename: str, now: datetime) -> tuple[str, datetime]:
        expires_in = int(DOWNLOAD_TTL.total_seconds())
        signed = self._json("POST", f"/object/sign/{self.bucket}/{quote(key)}",
                            {"expiresIn": expires_in})  # fmt: skip
        return f"{self.base}{signed['signedURL']}&download={quote(filename)}", now + DOWNLOAD_TTL

    def put(self, key: str, data: bytes) -> None:
        self._call("POST", self._object(key), data,
                   **{"Content-Type": "application/octet-stream", "x-upsert": "true"})  # fmt: skip

    def open(self, key: str) -> bytes:
        return self._call("GET", self._object(key))

    def exists(self, key: str) -> bool:
        try:
            self._call("HEAD", self._object(key))
        except urllib.error.HTTPError as error:
            if error.code in (400, 404):
                return False
            raise
        return True

    def delete(self, key: str) -> None:
        self._json("DELETE", f"/object/{self.bucket}", {"prefixes": [key]})
