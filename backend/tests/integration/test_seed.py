"""Backend guarantee 4: `app.seed` gives a verified demo user, a workspace and the sample files."""

import pytest
from conftest import with_csrf
from fastapi.testclient import TestClient

from app.config import Settings
from app.db.base import Base
from app.db.engine import make_engine
from app.main import create_app
from app.seed import DEMO, seed


def test_the_demo_user_signs_in_and_finds_the_sample_files_once(db_url, tmp_path):
    Base.metadata.create_all(make_engine(db_url))
    settings = Settings(_env_file=None, database_url=db_url, data_dir=tmp_path)

    seed(settings)
    seed(settings)

    client = with_csrf(TestClient(create_app(settings)))
    client.post("/api/v1/auth/login", json={"email": DEMO["email"], "password": DEMO["password"]})
    me = client.get("/api/v1/auth/me").json()
    files = client.get(f"/api/v1/workspaces/{me['memberships'][0]['id']}/files").json()["items"]
    assert me["email_verified"] is True
    assert sorted((f["display_name"], f["status"]) for f in files) == [
        ("orders.csv", "ready"),
        ("payments.json", "ready"),
    ]


def test_it_refuses_a_production_database(tmp_path):
    """The demo password is public, so the seed never runs against production."""
    db_url = f"sqlite:///{(tmp_path / 'prod.db').as_posix()}"  # S-46: no TLS-less Postgres
    settings = Settings(_env_file=None, app_env="production", database_url=db_url,
                        data_dir=tmp_path, jwt_secret="j" * 32, mfa_key="m" * 32)  # fmt: skip

    with pytest.raises(SystemExit, match="production"):
        seed(settings)
