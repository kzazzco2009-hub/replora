"""§2 auth endpoints (docs/api_contract.md). Contract stubs: each one answers 501 until Phase 5."""

import secrets
import time
from uuid import UUID, uuid7

from fastapi import APIRouter, Request, Response
from sqlalchemy import delete, select

from app.api.csrf import issue_csrf
from app.api.problem import (
    ERROR_RESPONSES,
    NOT_FOUND_RESPONSE,
    WRONG_SECRET_RESPONSE,
    ProblemError,
)
from app.api.session import (
    REFRESH_COOKIE,
    caller,
    clear_session_cookies,
    database,
    now,
    set_session_cookies,
    unauthenticated,
)
from app.api.v1.auth_models import (
    EmailRequest,
    ExportAccepted,
    ExportStatus,
    LoginRequest,
    Me,
    MfaChallengeRequest,
    MfaCodeRequest,
    MfaDisableRequest,
    MfaEnrollment,
    MfaRequired,
    PasswordRequest,
    RegisterRequest,
    ResetPasswordRequest,
    Session,
    TokenRequest,
    UpdateMeRequest,
    User,
)
from app.api.v1.workspace_models import Workspace
from app.auth import accounts, audit, limits, one_time, privacy, sessions, totp
from app.auth.mail import compose
from app.auth.one_time import MFA_CHALLENGE_TTL
from app.auth.passwords import hash_password, verify_password
from app.auth.tokens import digest
from app.db import models as m

MFA_COOKIE = "replora_mfa_challenge"
FORGOT_FLOOR = 1.5
"""T5.11, S-26: forgot-password answers in at least this many seconds, known email or not.

It covers the known path's extra work (reset token, audit row, the email's HTTPS call), so the
answer time doesn't tell whether an account exists. Vercel has no `waitUntil` for Python, so the
email can't safely be sent after the response.
"""

router = APIRouter(prefix="/auth", tags=["auth"], responses=ERROR_RESPONSES)


@router.get("/csrf", status_code=204)
def get_csrf(request: Request, response: Response) -> None:
    """Set the readable `replora_csrf` cookie (call at app start when it is missing)."""
    issue_csrf(request, response)


@router.post("/register", status_code=202, response_class=Response)
def register(body: RegisterRequest, request: Request) -> Response:
    """Always 202 with no body (no enumeration, S‑26).

    A new address gets the verification email; an existing account gets a notice email instead.
    """
    ip = client_ip(request)
    with database(request).begin() as session:
        if (limited := limits.over(session, limits.REGISTER, [ip], now(request))) is None:
            limits.hit(session, limits.REGISTER, ip, now(request))
            user, created = accounts.register(
                session,
                body.email,
                body.password,
                body.display_name,
                body.locale,
                body.timezone or "UTC",
            )
            audit.record(session, "auth.register", user.id, ip_hash=ip)
    if limited is not None:
        raise limited
    with database(request).begin() as session:
        if created:
            token = one_time.issue(session, user, "verify", now(request))
            message = compose(
                user.email, "verify", user.locale, link(request, user.locale, "verify-email", token)
            )
        else:
            message = compose(user.email, "account_exists", user.locale)
    request.app.state.mailer.send(message)
    return Response(status_code=202)


@router.post("/login")
def login(body: LoginRequest, request: Request, response: Response) -> User | MfaRequired:
    """Start a session, or return `mfa_required` with a challenge cookie."""
    ip, account = client_ip(request), digest(accounts.normal_email(body.email))
    with database(request).begin() as session:
        limited = limits.over(session, limits.LOGIN, [ip, account], now(request))
        user = None if limited else accounts.authenticate(session, body.email, body.password)
        if limited is None and user is None:
            for subject in (ip, account):
                limits.hit(session, limits.LOGIN, subject, now(request))
            known = accounts.find_user(session, body.email)
            audit.record(session, "auth.login_failed", known.id if known else None, ip_hash=ip)
        if user is not None and user.mfa_enabled_at is not None:
            token = one_time.issue(session, user, "mfa", now(request), MFA_CHALLENGE_TTL)
        elif user is not None:
            row, refresh_token = _start_session(session, request, user, ip)
    if limited is not None:
        raise limited
    if user is None:
        raise ProblemError(401, "INVALID_CREDENTIALS", "Invalid credentials")
    if user.mfa_enabled_at is not None:
        # S-28: no session yet. The challenge cookie is random, hashed, bound, 5 minutes, once.
        response.set_cookie(MFA_COOKIE, token, max_age=int(MFA_CHALLENGE_TTL.total_seconds()),
                            path="/", httponly=True, samesite="lax",
                            secure=request.app.state.settings.app_env == "production")  # fmt: skip
        return MfaRequired(mfa_required=True)
    set_session_cookies(request, response, row, refresh_token)
    issue_csrf(request, response)
    return to_user(user)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response) -> None:
    """Revoke the current session and clear its cookies."""
    try:
        signed_in = caller(request)
    except ProblemError:
        signed_in = None
    if signed_in is not None:
        with database(request).begin() as session:
            sessions.revoke(session, signed_in.session_id, now(request))
            audit.record(session, "auth.logout", signed_in.user.id, ip_hash=client_ip(request))
    clear_session_cookies(response)
    issue_csrf(request, response)


@router.post("/refresh", status_code=204)
def refresh(request: Request, response: Response) -> None:
    """Rotate the session cookies using the refresh cookie."""
    with database(request).begin() as session:
        rotated = sessions.rotate(session, request.cookies.get(REFRESH_COOKIE, ""), now(request))
    if rotated is None:
        raise unauthenticated()
    set_session_cookies(request, response, *rotated)


@router.get("/me")
def get_me(request: Request) -> Me:
    """The current user with their workspace memberships."""
    signed_in = request.state.caller
    with database(request)() as session:
        rows = session.execute(
            select(m.Workspace, m.Membership.role)
            .join(m.Membership, m.Membership.workspace_id == m.Workspace.id)
            .where(m.Membership.user_id == signed_in.user.id)
            .order_by(m.Workspace.created_at)
        ).all()
    memberships = [Workspace(id=w.id, name=w.name, role=role, created_at=w.created_at)
                   for w, role in rows]  # fmt: skip
    return Me(**to_user(signed_in.user).model_dump(), memberships=memberships)


@router.patch("/me")
def update_me(body: UpdateMeRequest, request: Request) -> User:
    """Update the profile: display name, locale, theme, timezone."""
    with database(request).begin() as session:
        user = session.get(m.User, request.state.caller.user.id)
        for field, value in body.model_dump(exclude_none=True).items():
            setattr(user, field, value)
    return to_user(user)


@router.delete("/me", status_code=202, responses=WRONG_SECRET_RESPONSE)
def delete_me(body: PasswordRequest, request: Request, response: Response) -> None:
    """Schedule account deletion after the grace period."""
    with database(request).begin() as session:
        user = session.get(m.User, request.state.caller.user.id)
        if not verify_password(body.password, user.password_hash)[0]:
            raise ProblemError(400, "PASSWORD_INCORRECT", "Wrong password")
        privacy.request_deletion(session, user, now(request))
        audit.record(session, "auth.deletion_requested", user.id, ip_hash=client_ip(request))
    clear_session_cookies(response)
    response.status_code = 202


@router.post("/verify-email", status_code=204, responses=WRONG_SECRET_RESPONSE)
def verify_email(body: TokenRequest, request: Request) -> None:
    """Confirm the email address with the emailed token."""
    with database(request).begin() as session:
        user = one_time.redeem(session, "verify", body.token, now(request))
        if user is None:
            raise token_invalid()
        user.email_verified_at = now(request)
        audit.record(session, "auth.email_verified", user.id, ip_hash=client_ip(request))


@router.post("/password/forgot", status_code=202, response_class=Response)
def forgot_password(body: EmailRequest, request: Request) -> Response:
    """Send a reset email if the account exists. Always 202 (no enumeration)."""
    began, ip, message = time.monotonic(), client_ip(request), None
    with database(request).begin() as session:
        if (limited := limits.over(session, limits.FORGOT, [ip], now(request))) is None:
            limits.hit(session, limits.FORGOT, ip, now(request))
            user = accounts.find_user(session, body.email)
            if user is not None and user.deleted_at is None:
                token = one_time.issue(session, user, "reset", now(request))
                page = link(request, user.locale, "reset-password", token)
                message = compose(user.email, "reset", user.locale, page)
                audit.record(session, "auth.reset_requested", user.id, ip_hash=ip)
    if limited is not None:
        raise limited
    if message is not None:
        request.app.state.mailer.send(message)
    time.sleep(max(0.0, FORGOT_FLOOR - (time.monotonic() - began)))
    return Response(status_code=202)


@router.post("/password/reset", status_code=204, responses=WRONG_SECRET_RESPONSE)
def reset_password(body: ResetPasswordRequest, request: Request) -> None:
    """Set a new password with the emailed token."""
    # S‑27: a new password signs every session out.
    with database(request).begin() as session:
        user = one_time.redeem(session, "reset", body.token, now(request))
        if user is None:
            raise token_invalid()
        user.password_hash = hash_password(body.password)
        one_time.revoke_all_sessions(session, user, now(request))
        audit.record(session, "auth.password_reset", user.id, ip_hash=client_ip(request))


@router.post("/mfa/enroll")
def enroll_mfa(request: Request) -> MfaEnrollment:
    """Start TOTP enrollment. MFA is not active until confirmed."""
    secret = totp.new_secret()
    codes = [secrets.token_hex(5) for _ in range(10)]
    with database(request).begin() as session:
        user = session.get(m.User, request.state.caller.user.id)
        if user.mfa_enabled_at is not None:
            raise ProblemError(409, "MFA_ALREADY_ENABLED", "MFA is already on")
        user.mfa_secret_enc = totp.encrypt(secret, request.app.state.mfa_key)
        session.execute(delete(m.MfaRecoveryCode).where(m.MfaRecoveryCode.user_id == user.id))
        session.add_all(
            m.MfaRecoveryCode(user_id=user.id, code_hash=digest(code)) for code in codes
        )
    return MfaEnrollment(otpauth_uri=totp.uri(secret, user.email), recovery_codes=codes)


@router.post("/mfa/enroll/confirm", status_code=204, responses=WRONG_SECRET_RESPONSE)
def confirm_mfa(body: MfaCodeRequest, request: Request) -> None:
    """Activate MFA with a code from the authenticator app."""
    with database(request).begin() as session:
        user = session.get(m.User, request.state.caller.user.id)
        if user.mfa_secret_enc is None:
            raise ProblemError(409, "MFA_NOT_ENABLED", "Start enrollment first")
        _use_code(request, user, body.code)
        user.mfa_enabled_at = now(request)
        audit.record(session, "auth.mfa_enabled", user.id, ip_hash=client_ip(request))


@router.post("/mfa/challenge", responses=WRONG_SECRET_RESPONSE)
def mfa_challenge(body: MfaChallengeRequest, request: Request, response: Response) -> User:
    """Finish an MFA login with a TOTP code or a recovery code (uses the challenge cookie)."""
    ip, at = client_ip(request), now(request)
    with database(request).begin() as session:
        challenge = one_time.find(session, "mfa", request.cookies.get(MFA_COOKIE, ""), at)
        failure = ProblemError(401, "MFA_CHALLENGE_INVALID", "Sign in again")
        if challenge is not None:
            user = session.get(m.User, challenge.user_id)
            subjects = [ip, digest(accounts.normal_email(user.email))]
            failure = limits.over(session, limits.LOGIN, subjects, at)
        if challenge is not None and failure is None:
            if _second_factor(session, request, user, body):
                challenge.used_at = at
                row, refresh_token = _start_session(session, request, user, ip)
            else:
                for subject in subjects:
                    limits.hit(session, limits.LOGIN, subject, at)
                audit.record(session, "auth.login_failed", user.id, ip_hash=ip)
                failure = ProblemError(400, "MFA_CODE_INVALID", "Wrong code")
    if failure is not None:
        raise failure
    response.delete_cookie(MFA_COOKIE, path="/", httponly=True, samesite="lax")
    set_session_cookies(request, response, row, refresh_token)
    issue_csrf(request, response)
    return to_user(user)


@router.delete("/mfa", status_code=204, responses=WRONG_SECRET_RESPONSE)
def disable_mfa(body: MfaDisableRequest, request: Request) -> None:
    """Turn MFA off (needs the password and a current code)."""
    with database(request).begin() as session:
        user = session.get(m.User, request.state.caller.user.id)
        if user.mfa_enabled_at is None:
            raise ProblemError(409, "MFA_NOT_ENABLED", "MFA is off")
        if not verify_password(body.password, user.password_hash)[0]:
            raise ProblemError(400, "PASSWORD_INCORRECT", "Wrong password")
        _use_code(request, user, body.code)
        user.mfa_secret_enc = user.mfa_enabled_at = user.mfa_last_step = None
        session.execute(delete(m.MfaRecoveryCode).where(m.MfaRecoveryCode.user_id == user.id))
        audit.record(session, "auth.mfa_disabled", user.id, ip_hash=client_ip(request))


@router.post("/me/export", status_code=202)
def start_export(request: Request) -> ExportAccepted:
    """Start an export of the user's data."""
    user, export_id = request.state.caller.user, uuid7()
    key = privacy.export_key(user.id, export_id)
    with database(request).begin() as session:
        data = privacy.export_archive(session, session.get(m.User, user.id))
        session.add(m.Export(id=export_id, user_id=user.id, storage_key=key))
        audit.record(session, "auth.export_started", user.id, ip_hash=client_ip(request))
    request.app.state.storage.put(key, data)
    return ExportAccepted(export_id=export_id)


@router.get("/me/export/{export_id}", responses=NOT_FOUND_RESPONSE)
def get_export(export_id: UUID, request: Request) -> ExportStatus:
    """Poll an export; `url` is set when it is ready."""
    storage, key = (
        request.app.state.storage,
        privacy.export_key(request.state.caller.user.id, export_id),
    )
    if not storage.exists(key):
        raise ProblemError(404, "NOT_FOUND", "Not found")
    url, _ = storage.signed_download_url(key, "replora-export.zip", now(request))
    return ExportStatus(status="ready", url=url)


@router.get("/sessions")
def list_sessions(request: Request) -> list[Session]:
    """The current user's active sessions."""
    signed_in, at = request.state.caller, now(request)
    with database(request)() as session:
        rows = session.scalars(
            select(m.Session)
            .where(m.Session.user_id == signed_in.user.id, m.Session.revoked_at.is_(None),
                   m.Session.expires_at > at)
            .order_by(m.Session.created_at)
        ).all()  # fmt: skip
    return [Session(id=row.id, user_agent=row.user_agent, created_at=row.created_at,
                    expires_at=row.expires_at, current=row.id == signed_in.session_id)
            for row in rows]  # fmt: skip


@router.delete("/sessions/{session_id}", status_code=204, responses=NOT_FOUND_RESPONSE)
def revoke_session(session_id: UUID, request: Request, response: Response) -> None:
    """Revoke a session. Revoking the current one also clears its cookies."""
    signed_in = request.state.caller
    with database(request).begin() as session:
        row = session.get(m.Session, session_id)
        if row is None or row.user_id != signed_in.user.id or row.revoked_at is not None:
            raise ProblemError(404, "NOT_FOUND", "Not found")
        sessions.revoke(session, session_id, now(request))
        audit.record(session, "auth.session_revoked", signed_in.user.id,
                     ip_hash=client_ip(request))  # fmt: skip
    if session_id == signed_in.session_id:
        clear_session_cookies(response)


def to_user(row: m.User) -> User:
    return User(id=row.id, email=row.email, display_name=row.display_name, locale=row.locale,
                theme=row.theme, timezone=row.timezone, mfa_enabled=row.mfa_enabled_at is not None,
                email_verified=row.email_verified_at is not None,
                created_at=row.created_at)  # fmt: skip


def token_invalid() -> ProblemError:
    return ProblemError(400, "TOKEN_INVALID", "Invalid or expired token")


def link(request: Request, locale: str, page: str, token: str) -> str:
    """A one-time link to a frontend page, in the email's language (routes are `/{locale}/...`)."""
    return f"{request.app.state.settings.app_url}/{locale}/{page}?token={token}"


def client_ip(request: Request) -> str:
    """The caller's IP as an HMAC: it can be counted and compared, never read back."""
    host = request.client.host if request.client else "unknown"
    return limits.ip_hash(host, request.app.state.jwt_key)


def _code_ok(request: Request, user: m.User, code: str) -> bool:
    """Whether a current TOTP code is right; its step is then used up."""
    secret = totp.decrypt(user.mfa_secret_enc, request.app.state.mfa_key)
    step = totp.verify(secret, code, now(request), user.mfa_last_step)
    if step is not None:
        user.mfa_last_step = step
    return step is not None


def _use_code(request: Request, user: m.User, code: str) -> None:
    """Accept a current TOTP code once, or answer 400 `MFA_CODE_INVALID`."""
    if not _code_ok(request, user, code):
        raise ProblemError(400, "MFA_CODE_INVALID", "Wrong code")


def _second_factor(session, request: Request, user: m.User, body: MfaChallengeRequest) -> bool:
    """A TOTP code, or a recovery code that hasn't been used (then it is)."""
    if body.code is not None:
        return _code_ok(request, user, body.code)
    row = session.scalars(select(m.MfaRecoveryCode).where(
        m.MfaRecoveryCode.user_id == user.id,
        m.MfaRecoveryCode.code_hash == digest(body.recovery_code),
        m.MfaRecoveryCode.used_at.is_(None),
    )).first()  # fmt: skip
    if row is not None:
        row.used_at = now(request)
    return row is not None


def _start_session(session, request: Request, user: m.User, ip: str):
    agent = request.headers.get("user-agent")
    started = sessions.start(session, user.id, now(request), user_agent=agent, ip_hash=ip)
    audit.record(session, "auth.login", user.id, ip_hash=ip)
    return started
