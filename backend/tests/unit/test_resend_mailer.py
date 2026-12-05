"""P19.2 the Resend mailer (D4): one HTTPS call per message, the key never logged (S-02)."""

import json
import urllib.request

import pytest
from pydantic import SecretStr

from app.auth.mail import ResendMailer, compose, mailer_of
from app.config import PRODUCTION_SECRETS, Settings
from app.main import create_app

KEY = SecretStr("re_test_" + "x" * 24)


def make_settings(**env: str) -> Settings:
    return Settings(_env_file=None, **env)


def captured():
    sent: list[urllib.request.Request] = []
    return sent, lambda request: sent.append(request) or b'{"id": "e-1"}'


def test_a_message_is_one_post_to_resend_with_the_key_as_bearer():
    sent, send = captured()
    mailer = ResendMailer(KEY, "Replora <no-reply@example.com>", send)

    mailer.send(compose("salma@example.com", "verify", "ar", "https://app/verify#t"))

    [request] = sent
    assert (request.full_url, request.get_method()) == ("https://api.resend.com/emails", "POST")
    assert request.get_header("Authorization") == f"Bearer {KEY.get_secret_value()}"
    assert json.loads(request.data) == {
        "from": "Replora <no-reply@example.com>",
        "to": ["salma@example.com"],
        "subject": "تأكيد بريدك الإلكتروني في Replora",
        "text": "https://app/verify#t",
    }


def test_the_key_is_never_in_the_mailers_repr():
    assert KEY.get_secret_value() not in repr(ResendMailer(KEY, "a@example.com"))


def test_a_failed_send_raises():
    def refuse(request):
        raise urllib.error.HTTPError(request.full_url, 422, "invalid", {}, None)

    with pytest.raises(urllib.error.HTTPError):
        ResendMailer(KEY, "a@example.com", refuse).send(compose("b@example.com", "reset", "en"))


def test_the_mailer_comes_from_the_settings():
    assert mailer_of(make_settings()) is None
    mailer = mailer_of(make_settings(resend_api_key=KEY.get_secret_value(),
                                     mail_from="Replora <no-reply@example.com>"))  # fmt: skip
    assert isinstance(mailer, ResendMailer)


def test_production_needs_the_resend_key_and_then_starts():
    assert "resend_api_key" in PRODUCTION_SECRETS
    settings = make_settings(
        app_env="production", openrouter_api_key="sk-or-v1-" + "x" * 64, jwt_secret="j" * 64,
        mfa_key="m" * 64, resend_api_key=KEY.get_secret_value(),
        mail_from="Replora <no-reply@example.com>",
    )  # fmt: skip

    assert create_app(settings, mailer_of(settings)).state.mailer.sender == settings.mail_from
