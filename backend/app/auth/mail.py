"""Outgoing email (P5.4, P19.2). Locally it goes to the console; in production through Resend (D4).

Only these four messages exist. A message carries a link with a one-time token (verify, reset,
invite), or nothing secret at all (`account_exists`).
"""

import json
import sys
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal, Protocol

from pydantic import SecretStr

from app.config import Settings

RESEND_URL = "https://api.resend.com/emails"
TIMEOUT = 10

Kind = Literal["verify", "reset", "account_exists", "invite"]

SUBJECTS = {
    "verify": {"ar": "تأكيد بريدك الإلكتروني في Replora", "en": "Confirm your Replora email"},
    "reset": {"ar": "إعادة تعيين كلمة المرور في Replora", "en": "Reset your Replora password"},
    "invite": {"ar": "دعوة للانضمام إلى مساحة عمل في Replora",
               "en": "You're invited to a Replora workspace"},
    "account_exists": {"ar": "لديك حساب في Replora بالفعل",
                       "en": "You already have a Replora account"},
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


def mailer_of(settings: Settings) -> ResendMailer | None:
    """Resend when its key and sender are set; otherwise None (the console outside production)."""
    if settings.resend_api_key is None or settings.mail_from is None:
        return None
    return ResendMailer(settings.resend_api_key, settings.mail_from)


def compose(to: str, kind: Kind, locale: str, link: str | None = None) -> Message:
    subject = SUBJECTS[kind]["ar" if locale == "ar" else "en"]
    return Message(to=to, kind=kind, subject=subject, body=link or subject)
