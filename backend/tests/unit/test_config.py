"""S-02: configuration comes from the environment, and secrets never leak."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.auth.mail import Outbox
from app.config import Settings
from app.main import create_app

FAKE_KEY = "sk-or-v1-not-a-real-key"
FAKE_JWT = "not-a-real-signing-key-0123456789abcdef0123"


def make_settings(**env: str) -> Settings:
    """Settings from explicit values only, never from the developer's real `.env`."""
    return Settings(_env_file=None, **env)


def test_unknown_app_env_is_rejected():
    with pytest.raises(ValidationError) as excinfo:
        make_settings(app_env="staging-typo")

    [error] = excinfo.value.errors()
    assert error["loc"] == ("app_env",)
    assert error["type"] == "literal_error"


def test_secret_is_not_exposed_in_repr_or_dump():
    settings = make_settings(openrouter_api_key=FAKE_KEY)

    assert FAKE_KEY not in repr(settings)
    assert FAKE_KEY not in str(settings.model_dump())
    assert settings.openrouter_api_key.get_secret_value() == FAKE_KEY


def test_settings_read_from_environment(monkeypatch):
    monkeypatch.setenv("APP_ENV", "test")

    assert make_settings().app_env == "test"


def test_blank_value_from_env_example_falls_back_to_default(monkeypatch):
    monkeypatch.setenv("APP_ENV", "")

    assert make_settings().app_env == "development"


def test_production_refuses_to_start_without_its_secrets():
    with pytest.raises(ValidationError, match="jwt_secret, mfa_key"):
        make_settings(app_env="production")


def test_production_with_ai_off_needs_no_openrouter_key():
    """The AI planner is off in production for now (decisions.md, 2026-12-04)."""
    settings = make_settings(app_env="production", jwt_secret=FAKE_JWT, mfa_key=FAKE_JWT,
                             resend_api_key=FAKE_JWT)  # fmt: skip

    assert settings.openrouter_api_key is None


def test_production_with_an_ai_model_needs_the_openrouter_key():
    with pytest.raises(ValidationError, match="openrouter_api_key"):
        make_settings(app_env="production", jwt_secret=FAKE_JWT, mfa_key=FAKE_JWT,
                      openrouter_model="some/model:free")  # fmt: skip


def test_production_refuses_to_start_with_debug_on():
    with pytest.raises(ValidationError, match="debug"):
        make_settings(
            app_env="production",
            openrouter_api_key=FAKE_KEY,
            jwt_secret=FAKE_JWT,
            mfa_key=FAKE_JWT,
            resend_api_key=FAKE_JWT,
            debug="true",
        )


def test_refusal_never_echoes_a_secret():
    with pytest.raises(ValidationError) as excinfo:
        make_settings(
            app_env="production",
            openrouter_api_key=FAKE_KEY,
            jwt_secret=FAKE_JWT,
            mfa_key=FAKE_JWT,
            resend_api_key=FAKE_JWT,
            debug="true",
        )

    assert "input_value" not in str(excinfo.value)
    assert FAKE_KEY[:4] not in str(excinfo.value)


def test_development_needs_no_secrets_and_may_debug():
    settings = make_settings(app_env="development", debug="true")

    assert settings.debug is True
    assert create_app(settings).debug is True


def test_production_refuses_the_console_mailer():
    """It prints one-time tokens to the log (P8.8 finding 2)."""
    settings = make_settings(
        app_env="production",
        openrouter_api_key=FAKE_KEY,
        jwt_secret=FAKE_JWT,
        mfa_key=FAKE_JWT,
        resend_api_key=FAKE_JWT,
    )

    with pytest.raises(ValueError, match="email sender"):
        create_app(settings)


def test_api_docs_are_disabled_in_production():
    client = TestClient(
        create_app(
            make_settings(
                app_env="production",
                openrouter_api_key=FAKE_KEY,
                jwt_secret=FAKE_JWT,
                mfa_key=FAKE_JWT,
                resend_api_key=FAKE_JWT,
            ),
            Outbox(),
        )
    )

    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404


def test_api_docs_are_served_in_development():
    client = TestClient(create_app(make_settings(app_env="development")))

    assert client.get("/docs").status_code == 200


SUPABASE = "postgresql://replora_app.ref:pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
SECRETS = {"jwt_secret": FAKE_JWT, "mfa_key": "x" * 44}


@pytest.mark.parametrize(
    "url", [SUPABASE, SUPABASE + "?sslmode=prefer", SUPABASE + "?sslmode=disable"]
)
def test_production_refuses_a_postgres_url_without_tls(url):
    """S-46: TLS to the database is required in production, not left to how the URL was pasted."""
    with pytest.raises(ValidationError, match="sslmode"):
        make_settings(app_env="production", database_url=url, **SECRETS)


@pytest.mark.parametrize("mode", ["require", "verify-ca", "verify-full"])
def test_production_accepts_a_postgres_url_with_tls(mode):
    settings = make_settings(app_env="production", database_url=f"{SUPABASE}?sslmode={mode}",
                             **SECRETS)  # fmt: skip
    assert settings.database_url.endswith(mode)


def test_production_refuses_to_start_without_the_ocr_models(monkeypatch):
    """P16.2, S-35: the models are fetched at build; a missing or changed one stops start-up."""
    monkeypatch.setattr("app.main.model_problems", lambda: ["arabic.onnx is missing"])
    settings = make_settings(
        app_env="production",
        openrouter_api_key=FAKE_KEY,
        jwt_secret=FAKE_JWT,
        mfa_key=FAKE_JWT,
        resend_api_key=FAKE_JWT,
    )

    with pytest.raises(ValueError, match="arabic.onnx is missing"):
        create_app(settings, Outbox())


def test_development_starts_without_the_ocr_models(monkeypatch):
    monkeypatch.setattr("app.main.model_problems", lambda: ["arabic.onnx is missing"])

    assert create_app(make_settings(app_env="development"))
