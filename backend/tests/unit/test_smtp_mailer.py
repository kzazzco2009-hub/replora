"""P19.2 the SMTP mailer (D4 until commercial launch): STARTTLS, login, one message per send."""

import smtplib
import ssl
from email.message import EmailMessage

import pytest
from pydantic import SecretStr

from app.auth.mail import ResendMailer, SmtpMailer, compose, mailer_of
from app.config import PRODUCTION_SECRETS, Settings
from app.main import create_app

PASSWORD = SecretStr("abcd efgh ijkl mnop")
SENDER = "Replora <replora.mail@gmail.com>"


def make_settings(**env: str) -> Settings:
    return Settings(_env_file=None, **env)


class FakeSmtp:
    """Records what the mailer asks of the server, in order."""

    def __init__(self, fail: Exception | None = None) -> None:
        self.calls: list[tuple] = []
        self.fail = fail

    def __call__(self, host: str, port: int) -> FakeSmtp:
        self.calls.append(("connect", host, port))
        return self

    def __enter__(self) -> FakeSmtp:
        return self

    def __exit__(self, *exc) -> None:
        self.calls.append(("quit",))

    def starttls(self, *, context: ssl.SSLContext | None = None) -> None:
        self.calls.append(("starttls",))
        self.context = context

    def login(self, user: str, password: str) -> None:
        if self.fail:
            raise self.fail
        self.calls.append(("login", user, password))

    def send_message(self, message: EmailMessage) -> None:
        self.calls.append(("send", message))


def test_a_message_goes_over_starttls_after_login():
    server = FakeSmtp()
    mailer = SmtpMailer("smtp.gmail.com", 587, "replora.mail@gmail.com", PASSWORD, SENDER, server)

    mailer.send(compose("salma@example.com", "verify", "ar", "https://app/verify#t"))

    connect, starttls, login, (_, message), quit_ = server.calls
    assert connect == ("connect", "smtp.gmail.com", 587)
    assert (starttls, quit_) == (("starttls",), ("quit",))
    assert login == ("login", "replora.mail@gmail.com", PASSWORD.get_secret_value())
    assert (message["From"], message["To"]) == (SENDER, "salma@example.com")
    assert message["Subject"] == "تأكيد بريدك الإلكتروني في Replora"
    assert message.get_content().strip() == "https://app/verify#t"


def test_starttls_verifies_the_server_certificate_and_name():
    server = FakeSmtp()
    SmtpMailer("smtp.gmail.com", 587, "u@gmail.com", PASSWORD, SENDER, server).send(
        compose("salma@example.com", "verify", "en", "https://app/verify#t")
    )

    assert server.context.verify_mode == ssl.CERT_REQUIRED
    assert server.context.check_hostname


def test_the_password_is_never_in_the_mailers_repr():
    mailer = SmtpMailer("smtp.gmail.com", 587, "u@gmail.com", PASSWORD, SENDER)
    assert PASSWORD.get_secret_value() not in repr(mailer)


def test_a_refused_login_raises():
    server = FakeSmtp(fail=smtplib.SMTPAuthenticationError(535, b"bad credentials"))
    mailer = SmtpMailer("smtp.gmail.com", 587, "u@gmail.com", PASSWORD, SENDER, server)

    with pytest.raises(smtplib.SMTPAuthenticationError):
        mailer.send(compose("b@example.com", "reset", "en"))


def test_smtp_settings_make_an_smtp_mailer_and_resend_wins_when_its_key_is_set():
    smtp = {"smtp_user": "u@gmail.com", "smtp_password": "p", "mail_from": SENDER}

    mailer = mailer_of(make_settings(**smtp))
    assert isinstance(mailer, SmtpMailer)
    assert (mailer.host, mailer.port) == ("smtp.gmail.com", 587)
    assert isinstance(mailer_of(make_settings(**smtp, resend_api_key="re_x")), ResendMailer)


PRODUCTION = {"app_env": "production", "openrouter_api_key": "sk-or-v1-" + "x" * 64,
              "jwt_secret": "j" * 64, "mfa_key": "m" * 64}  # fmt: skip


def test_production_starts_with_smtp_and_no_resend_key():
    assert "resend_api_key" not in PRODUCTION_SECRETS
    settings = make_settings(**PRODUCTION, smtp_user="u@gmail.com", smtp_password="p",
                             mail_from=SENDER)  # fmt: skip

    assert isinstance(create_app(settings, mailer_of(settings)).state.mailer, SmtpMailer)


def test_production_without_any_sender_refuses_to_start():
    settings = make_settings(**PRODUCTION)

    with pytest.raises(ValueError, match="email sender"):
        create_app(settings, mailer_of(settings))
