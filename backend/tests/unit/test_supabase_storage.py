"""P8.8: SupabaseStorage speaks the Supabase Storage v1 API (the live spike proves the service)."""

import io
import json
import urllib.error
from datetime import UTC, datetime, timedelta

import pytest

from app.files.service import MAX_FILE_SIZE
from app.storage import supabase
from app.storage.supabase import SupabaseStorage

NOW = datetime(2026, 12, 1, 12, tzinfo=UTC)
BASE = "https://ref.supabase.co/storage/v1"


class Fake:
    def __init__(self, answer: bytes = b"{}", error: int | None = None) -> None:
        self.answer, self.error, self.requests = answer, error, []

    def __call__(self, request, timeout):
        self.requests.append(request)
        if self.error:
            raise urllib.error.HTTPError(request.full_url, self.error, "x", {}, None)
        return io.BytesIO(self.answer)


@pytest.fixture
def fake(monkeypatch):
    def install(answer: bytes = b"{}", error: int | None = None) -> Fake:
        stub = Fake(answer, error)
        monkeypatch.setattr(supabase.urllib.request, "urlopen", stub)
        return stub

    return install


def storage(key: str = "sb_secret_abc") -> SupabaseStorage:
    return SupabaseStorage("https://ref.supabase.co/", key, "replora-files")


def test_an_upload_url_is_a_signed_put_straight_to_supabase(fake):
    stub = fake(json.dumps({"url": "/object/upload/sign/replora-files/w/f?token=t"}).encode())

    upload = storage().create_upload_url("w/f", 10, NOW)

    (request,) = stub.requests
    assert (request.method, request.full_url) == (
        "POST",
        f"{BASE}/object/upload/sign/replora-files/w/f",
    )
    assert upload.url == f"{BASE}/object/upload/sign/replora-files/w/f?token=t"
    assert (upload.method, upload.expires_at) == ("PUT", NOW + timedelta(hours=2))


def test_a_download_url_is_signed_for_five_minutes_as_an_attachment(fake):
    stub = fake(json.dumps({"signedURL": "/object/sign/replora-files/w/f?token=t"}).encode())

    url, expires = storage().signed_download_url("w/f", "report 1.csv", NOW)

    assert json.loads(stub.requests[0].data) == {"expiresIn": 300}
    assert url == f"{BASE}/object/sign/replora-files/w/f?token=t&download=report%201.csv"
    assert expires == NOW + timedelta(minutes=5)


def test_put_upserts_and_delete_removes_the_prefix(fake):
    stub = fake()
    storage().put("w/f", b"bytes")
    storage().delete("w/f")

    put, delete = stub.requests
    assert (put.method, put.full_url, put.data) == (
        "POST",
        f"{BASE}/object/replora-files/w/f",
        b"bytes",
    )
    assert put.get_header("X-upsert") == "true"
    assert (delete.method, json.loads(delete.data)) == ("DELETE", {"prefixes": ["w/f"]})


@pytest.mark.parametrize(("error", "exists"), [(None, True), (404, False), (400, False)])
def test_exists_reads_the_head_status(fake, error, exists):
    fake(error=error)
    assert storage().exists("w/f") is exists


def test_the_new_secret_key_goes_only_in_apikey(fake):
    stub = fake(b"data")
    storage().open("w/f")
    assert stub.requests[0].get_header("Apikey") == "sb_secret_abc"
    assert stub.requests[0].get_header("Authorization") is None


def test_a_legacy_service_role_jwt_also_goes_in_authorization(fake):
    stub = fake(b"data")
    storage("eyJlegacy").open("w/f")
    assert stub.requests[0].get_header("Authorization") == "Bearer eyJlegacy"


def test_only_an_https_url_is_accepted():
    with pytest.raises(ValueError, match="https"):
        SupabaseStorage("file:///etc", "k", "b")


def test_the_bucket_is_private_and_limited_to_the_upload_size():
    settings = supabase.BUCKET_SETTINGS

    assert settings["public"] is False
    assert settings["file_size_limit"] == MAX_FILE_SIZE


def test_every_type_the_storage_sends_is_one_the_bucket_allows(fake):
    """The bucket refuses other types, so nobody can store a file Supabase would serve as HTML."""
    stub = fake(json.dumps({"url": "/object/upload/sign/replora-files/w/f?token=t"}).encode())

    upload = storage().create_upload_url("w/f", 10, NOW)
    storage().put("w/f", b"bytes")

    sent = {upload.headers["Content-Type"], stub.requests[-1].get_header("Content-type")}
    assert sent == set(supabase.BUCKET_SETTINGS["allowed_mime_types"])
