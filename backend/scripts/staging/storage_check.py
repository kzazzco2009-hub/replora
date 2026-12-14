"""P18.5, T18.4: set the bucket's limits (S-45), then check them against Supabase Storage.

From `backend/`:

    $env:SUPABASE_SECRET_KEY = Read-Host "Supabase secret key"
    uv run python scripts/staging/storage_check.py https://<ref>.supabase.co replora-files --apply
    Remove-Item Env:SUPABASE_SECRET_KEY

`--apply` first sets `BUCKET_SETTINGS`; without it the script only checks. Its test objects go
under `t18-4-check/<random>/` and are deleted at the end. Every `RESULT` line ends in PASS.
"""

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import UTC, datetime
from urllib.parse import quote

from app.files.service import MAX_FILE_SIZE
from app.storage.supabase import BUCKET_SETTINGS, CONTENT_TYPE, SupabaseStorage


def send(url: str, method: str = "GET", body: bytes | None = None, **headers: str):
    """`(status, body)` of one request, errors included."""
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def lifetime(url: str) -> int:
    """Seconds between a signed URL's token `iat` and `exp`."""
    payload = url.split("token=")[1].split("&")[0].split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    return claims["exp"] - claims["iat"]


def result(name: str, ok: bool, detail: object) -> None:
    print(f"RESULT {name}: {detail} -> {'PASS' if ok else 'FAIL'}")


def upload(storage: SupabaseStorage, key: str, data: bytes, content_type: str):
    url = storage.create_upload_url(key, len(data), datetime.now(UTC)).url
    status, body = send(url, "PUT", data, **{"Content-Type": content_type})
    return status, body[:120], url


def check_bucket(storage: SupabaseStorage, bucket: str) -> None:
    found = json.loads(storage._call("GET", f"/bucket/{bucket}"))
    settings = {name: found[name] for name in BUCKET_SETTINGS}
    result("bucket", settings == BUCKET_SETTINGS, settings)


def check_uploads(storage: SupabaseStorage, prefix: str) -> str:
    status, _, url = upload(storage, f"{prefix}/ok.bin", b"t18.4 check", CONTENT_TYPE)
    result("upload as octet-stream", status == 200, status)
    print(f"RESULT upload URL lifetime: {lifetime(url)} s (set by Supabase)")
    status, body, _ = upload(storage, f"{prefix}/page.html", b"<script>1</script>", "text/html")
    result("upload as text/html refused", status >= 400, (status, body))
    big = bytes(MAX_FILE_SIZE + 1)
    status, body, _ = upload(storage, f"{prefix}/big.bin", big, CONTENT_TYPE)
    result(f"upload of {len(big)} bytes refused", status >= 400, (status, body))
    return f"{prefix}/ok.bin"


def check_reads(storage: SupabaseStorage, bucket: str, key: str) -> None:
    status, _ = send(f"{storage.base}/object/public/{bucket}/{quote(key)}")
    result("public URL refused", status >= 400, status)
    status, _ = send(f"{storage.base}/object/{bucket}/{quote(key)}")
    result("unsigned GET refused", status >= 400, status)
    url, _ = storage.signed_download_url(key, "ok.bin", datetime.now(UTC))
    result("app download URL lifetime", lifetime(url) == 300, f"{lifetime(url)} s")
    short = storage._json("POST", f"/object/sign/{bucket}/{quote(key)}", {"expiresIn": 2})
    url = storage.base + short["signedURL"]
    first = send(url)
    time.sleep(5)
    later = send(url)
    result("signed URL works, then expires", first == (200, b"t18.4 check") and later[0] >= 400,
           (first[0], later[0], later[1][:80]))  # fmt: skip


def main() -> None:
    base, bucket = sys.argv[1], sys.argv[2]
    storage = SupabaseStorage(base, os.environ["SUPABASE_SECRET_KEY"], bucket)
    if "--apply" in sys.argv:
        storage._json("PUT", f"/bucket/{bucket}", BUCKET_SETTINGS)
        print(f"RESULT applied: {BUCKET_SETTINGS}")
    check_bucket(storage, bucket)
    prefix = f"t18-4-check/{uuid.uuid4().hex}"
    try:
        check_reads(storage, bucket, check_uploads(storage, prefix))
    finally:
        for name in ("ok.bin", "page.html", "big.bin"):
            storage.delete(f"{prefix}/{name}")


if __name__ == "__main__":
    main()
