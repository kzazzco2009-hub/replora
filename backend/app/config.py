"""Application settings, read from environment variables (and the repo-root `.env` locally)."""

from datetime import timedelta
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import make_url

from app.db.engine import normalized_url

REPO_ROOT = Path(__file__).resolve().parents[2]

PRODUCTION_SECRETS = ("jwt_secret", "mfa_key")
"""S-02: production refuses to start without these. Each phase adds the secrets it needs. The
OpenRouter key is needed only when an AI model is set (AI is off in production for now). Email
needs Resend or SMTP: `create_app` refuses production without a sender."""
TLS_MODES = ("require", "verify-ca", "verify-full")
"""S-46: the `sslmode` values that encrypt the database connection."""


class Settings(BaseSettings):
    """Runtime configuration. Secrets are `SecretStr`, so they never appear in logs or reprs."""

    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_ignore_empty=True,
        extra="ignore",
        hide_input_in_errors=True,
    )

    app_env: Literal["development", "test", "production"] = "development"
    debug: bool = False
    openrouter_api_key: SecretStr | None = None
    openrouter_model: str | None = None
    """P12.1: the AI model. It must end in `:free`; otherwise the AI planner is off."""
    app_url: str = "http://localhost:3000"
    """P5.4: where emailed links point (the frontend)."""
    allowed_origins: list[str] = ["http://localhost:3000"]
    """P5.3: an unsafe request that sends `Origin` must come from one of these (S-25)."""
    mfa_key: SecretStr | None = None
    """P5.11: encrypts TOTP secrets at rest (S-28). Outside production a fixed development key is
    used, so enrolled devices keep working across restarts."""
    jwt_secret: SecretStr | None = None
    """P5.2: signs access tokens (HS256, 256+ bits). Outside production a random key is made at
    startup, so a restart ends access tokens (15 minutes), not sessions."""
    database_url: str = f"sqlite:///{(REPO_ROOT / '.data' / 'replora.db').as_posix()}"
    """P4.1: SQLite under `.data/` locally; the Supabase pooler URL in production (Phase 18)."""
    data_dir: Path = REPO_ROOT / ".data"
    """Local data (exports until Phase 6 storage). Git-ignored."""
    workspace_quota_bytes: Annotated[int, Field(ge=1)] = 2 * 1024**3
    """P6.7: stored bytes per workspace (default 2 GiB). Over it, upload intents are 413."""
    deletion_grace_days: Annotated[int, Field(ge=0)] = 30
    """P5.10: an account is purged this long after the user deletes it."""
    approval_ttl_hours: Annotated[int, Field(ge=1)] = 24
    """P3.6: a run awaiting approval for longer than this expires."""
    supabase_url: str | None = None
    """P8.8: Supabase Storage (`https://<ref>.supabase.co`). Unset, files stay under `data_dir`."""
    supabase_secret_key: SecretStr | None = None
    """P8.8: the server-side `sb_secret_…` key (or the legacy `service_role`). Never the browser."""
    supabase_bucket: str = "replora-files"
    resend_api_key: SecretStr | None = None
    """P19.2: sends email through Resend (D4, after the commercial launch). Wins over SMTP."""
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str | None = None
    """P19.2: the SMTP login (D4, until the commercial launch): a dedicated Gmail account."""
    smtp_password: SecretStr | None = None
    """P19.2: that account's app password (2-step verification on)."""
    mail_from: str | None = None
    """P19.2: the sender: on a domain verified in Resend, or the Gmail account itself."""
    worker_secret: SecretStr | None = None
    """P8.8: guards `/api/internal/worker/step`, the serverless node chain. Unset, it is off."""
    cron_secret: SecretStr | None = None
    """P19.3: Vercel sends it as `Authorization: Bearer …` to `/api/internal/cron/housekeep`."""

    @property
    def deletion_grace(self) -> timedelta:
        return timedelta(days=self.deletion_grace_days)

    @property
    def approval_ttl(self) -> timedelta:
        return timedelta(hours=self.approval_ttl_hours)

    @model_validator(mode="after")
    def _production_is_safe(self) -> Self:
        """S-02: in production, every required secret is set and debug is off."""
        if self.app_env != "production":
            return self
        missing = [name for name in PRODUCTION_SECRETS if getattr(self, name) is None]
        if self.openrouter_model is not None and self.openrouter_api_key is None:
            missing.append("openrouter_api_key")
        if missing:
            raise ValueError(f"production needs: {', '.join(missing)}")
        if self.debug:
            raise ValueError("debug must be off in production")
        url = make_url(normalized_url(self.database_url))
        if url.get_backend_name() == "postgresql" and url.query.get("sslmode") not in TLS_MODES:
            raise ValueError("production DATABASE_URL needs sslmode=require (S-46)")
        return self
