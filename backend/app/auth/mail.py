"""Outgoing email (P5.4, P19.2). Locally it goes to the console. In production (D4) it goes over
SMTP (a Gmail account) until the commercial launch, then through Resend on our own domain.

Only these six messages exist. A message carries a link with a one-time token (verify, reset,
invite), a plain link to a page that needs a sign-in (the two for schedules), or nothing secret at
all (`account_exists`).
"""

import json
import smtplib
import ssl
import sys
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from email.message import EmailMessage
from typing import Literal, Protocol

from pydantic import SecretStr

from app.config import Settings

RESEND_URL = "https://api.resend.com/emails"
TIMEOUT = 10

Kind = Literal["verify", "reset", "account_exists", "invite", "schedule_skipped",
               "schedule_waiting"]  # fmt: skip

SUBJECTS = {
    "verify": {"ar": "تأكيد بريدك الإلكتروني في Replora", "en": "Confirm your Replora email"},
    "reset": {"ar": "إعادة تعيين كلمة المرور في Replora", "en": "Reset your Replora password"},
    "invite": {"ar": "دعوة للانضمام إلى مساحة عمل في Replora",
               "en": "You're invited to a Replora workspace"},
    "account_exists": {"ar": "لديك حساب في Replora بالفعل",
                       "en": "You already have a Replora account"},
    "schedule_skipped": {"ar": "لم يعمل التشغيل المجدول في Replora: لا يوجد ملف جديد يمكن استخدامه",
                         "en": "Your scheduled Replora run was skipped: no new file to use"},
    "schedule_waiting": {"ar": "التشغيل المجدول في Replora ينتظر مراجعتك",
                         "en": "Your scheduled Replora run is waiting for you"},
}  # fmt: skip


@dataclass(frozen=True)
class Message:
    to: str
    kind: Kind
    subject: str
    body: str


class Mailer(Protocol):
    def send(self, message: Message) -> None: ...


class ConsoleMailer:
    """The local sink: prints the message, link included, so a developer can click it."""

    def send(self, message: Message) -> None:
        print(f"--- email to {message.to}: {message.subject}\n{message.body}\n---",
              file=sys.stderr)  # fmt: skip


@dataclass
class Outbox:
    """A test sink that keeps every message."""

    sent: list[Message] = field(default_factory=list)

    def send(self, message: Message) -> None:
        self.sent.append(message)


def _post(request: urllib.request.Request) -> bytes:
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:  # noqa: S310 (https only)
        return response.read()


class ResendMailer:
    """One HTTPS call to Resend per message. A refused or failed send raises; the key is never
    shown (`SecretStr`)."""

    def __init__(self, key: SecretStr, sender: str,
                 send: Callable[[urllib.request.Request], bytes] = _post) -> None:  # fmt: skip
        self.key, self.sender, self.post = key, sender, send

    def __repr__(self) -> str:
        return f"ResendMailer(sender={self.sender!r})"

    def send(self, message: Message) -> None:
        body = {"from": self.sender, "to": [message.to], "subject": message.subject,
                "text": message.body}  # fmt: skip
        headers = {"Authorization": f"Bearer {self.key.get_secret_value()}",
                   "Content-Type": "application/json", "User-Agent": "replora"}  # fmt: skip
        self.post(
            urllib.request.Request(  # noqa: S310 (https only)
                RESEND_URL,
                data=json.dumps(body, ensure_ascii=False).encode(),
                headers=headers,
                method="POST",
            )
        )


def _smtp(host: str, port: int) -> smtplib.SMTP:
    return smtplib.SMTP(host, port, timeout=TIMEOUT)


class SmtpMailer:
    """One SMTP session per message: STARTTLS, login, send. A refused send raises; the password is
    never shown (`SecretStr`)."""

    def __init__(self, host: str, port: int, user: str, password: SecretStr, sender: str,
                 connect: Callable[[str, int], smtplib.SMTP] = _smtp) -> None:  # fmt: skip
        self.host, self.port, self.user, self.password = host, port, user, password
        self.sender, self.connect = sender, connect

    def __repr__(self) -> str:
        return f"SmtpMailer(host={self.host!r}, sender={self.sender!r})"

    def send(self, message: Message) -> None:
        email = EmailMessage()
        email["From"], email["To"], email["Subject"] = self.sender, message.to, message.subject
        email.set_content(message.body)
        with self.connect(self.host, self.port) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(self.user, self.password.get_secret_value())
            server.send_message(email)


def mailer_of(settings: Settings) -> Mailer | None:
    """Resend when its key is set, else SMTP when its login is set; None without a sender (the
    console outside production; `create_app` refuses production then)."""
    if settings.mail_from is None:
        return None
    if settings.resend_api_key is not None:
        return ResendMailer(settings.resend_api_key, settings.mail_from)
    if settings.smtp_user is not None and settings.smtp_password is not None:
        return SmtpMailer(settings.smtp_host, settings.smtp_port, settings.smtp_user,
                          settings.smtp_password, settings.mail_from)  # fmt: skip
    return None


def compose(to: str, kind: Kind, locale: str, link: str | None = None) -> Message:
    subject = SUBJECTS[kind]["ar" if locale == "ar" else "en"]
    return Message(to=to, kind=kind, subject=subject, body=link or subject)
