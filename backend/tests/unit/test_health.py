"""T0.1: `GET /api/v1/health` reports liveness and the backend version."""

from importlib.metadata import PackageNotFoundError, distribution, version

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_health_returns_ok_and_package_version():
    client = TestClient(create_app(Settings(_env_file=None)))

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": version("replora-backend")}


def test_health_works_without_package_metadata(monkeypatch):
    """Vercel installs only the dependencies of a large function, not the project itself."""

    def without_the_project(name):
        if name == "replora-backend":
            raise PackageNotFoundError(name)
        return distribution(name)

    monkeypatch.setattr("importlib.metadata.distribution", without_the_project)
    client = TestClient(create_app(Settings(_env_file=None)), raise_server_exceptions=False)
    assert client.get("/api/v1/health").status_code == 200
