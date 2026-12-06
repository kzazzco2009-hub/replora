"""Local demo data (backend_plan.md guarantee 4): `uv run python -m app.seed`.

A verified demo user with their personal workspace and the bilingual sample files. It goes through
the public API in process, so the files are detected and stored like any upload. Running it again
changes nothing. For local development only: it needs the dev dependencies (the test client).
"""

import re
from pathlib import Path

from fastapi.testclient import TestClient

from app.auth.mail import Outbox
from app.config import Settings
from app.main import create_app

DEMO = {"email": "demo@example.com", "password": "replora demo passphrase",
        "display_name": "Demo", "locale": "ar"}  # fmt: skip
SAMPLES = Path(__file__).parent / "files" / "samples"
API = "/api/v1"


def seed(settings: Settings) -> str:
    """Create what is missing; return the demo workspace id."""
    if settings.app_env == "production":
        raise SystemExit("app.seed refuses production: the demo password is public")
    app = create_app(settings)
    app.state.mailer = Outbox()
    client = TestClient(app)
    client.get(f"{API}/auth/csrf")
    client.event_hooks["request"] = [_csrf(client)]
    client.post(f"{API}/auth/register", json=DEMO)
    for message in app.state.mailer.sent:
        if message.kind == "verify":
            token = re.search(r"token=([\w-]+)", message.body).group(1)
            client.post(f"{API}/auth/verify-email", json={"token": token})
    client.post(f"{API}/auth/login", json={"email": DEMO["email"], "password": DEMO["password"]})
    ws = client.get(f"{API}/auth/me").json()["memberships"][0]["id"]
    present = {
        f["display_name"] for f in client.get(f"{API}/workspaces/{ws}/files").json()["items"]
    }
    for path in sorted(SAMPLES.iterdir()):
        if path.name not in present:
            _upload(client, ws, path.name, path.read_bytes())
    return ws


def _csrf(client: TestClient):
    def send_token(request) -> None:
        request.headers["X-CSRF-Token"] = client.cookies.get("replora_csrf", "")

    return send_token


def _upload(client: TestClient, ws: str, name: str, data: bytes) -> None:
    body = {"display_name": name, "size": len(data), "content_type": "application/octet-stream"}
    created = client.post(f"{API}/workspaces/{ws}/files/upload-intent", json=body).json()
    target = created["upload"]
    client.request(target["method"], target["url"], content=data, headers=target["headers"])
    client.post(f"{API}/workspaces/{ws}/files/{created['file_id']}/complete")


if __name__ == "__main__":
    seed(Settings())
    print(f"Seeded. Sign in as {DEMO['email']} / {DEMO['password']}")
