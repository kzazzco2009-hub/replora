"""FastAPI application factory."""

from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.routing import APIRoute

from app.api import internal, problem, v1
from app.api.body_cap import BodyCapMiddleware
from app.api.caching import ConditionalGetMiddleware
from app.api.security_headers import SecurityHeadersMiddleware
from app.auth.access import check_table
from app.auth.mail import ConsoleMailer, Mailer
from app.auth.tokens import new_secret
from app.config import Settings
from app.db.engine import make_engine, make_sessions
from app.observability import RequestIdMiddleware, configure_logging
from app.ocr.models import problems as model_problems
from app.planner.openrouter import client_of
from app.storage import routes as storage_routes
from app.storage.local import LocalStorage
from app.storage.supabase import SupabaseStorage

API_VERSION = "1.0.0"
"""The HTTP contract, frozen at P8.7. A change follows `docs/api_contract.md` §9."""


def operation_id(route: APIRoute) -> str:
    """Short, stable OpenAPI operationId (`auth_login`); it names the generated client function."""
    return f"{route.tags[0]}_{route.name}"


def create_app(settings: Settings | None = None, mailer: Mailer | None = None) -> FastAPI:
    """Build the Replora API. Interactive docs and the live OpenAPI are off in production."""
    settings = settings or Settings()
    docs = settings.app_env != "production"
    if mailer is None and not docs:
        raise ValueError("production needs a real email sender: the console one logs tokens")
    if not docs and (wrong := model_problems()):
        raise ValueError(f"production needs the OCR models (python -m app.ocr.models): {wrong}")
    app = FastAPI(
        title="Replora API",
        version=API_VERSION,
        debug=settings.debug,
        docs_url="/docs" if docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if docs else None,
        generate_unique_id_function=operation_id,
    )
    app.state.settings = settings
    app.state.sessions = make_sessions(make_engine(settings.database_url))
    app.state.jwt_key = (
        settings.jwt_secret.get_secret_value() if settings.jwt_secret else new_secret()
    )
    app.state.mfa_key = (
        settings.mfa_key.get_secret_value() if settings.mfa_key else "replora-development-mfa-key"
    )
    app.state.clock = lambda: datetime.now(UTC)
    app.state.mailer = mailer or ConsoleMailer()
    app.state.planner = client_of(settings)
    app.state.storage = _storage(settings, app.state.jwt_key + ":storage")
    app.include_router(v1.router)
    app.include_router(storage_routes.router)
    app.include_router(internal.router)
    problem.install(app)
    paths = app.openapi()["paths"]
    check_table((method.upper(), path) for path, ops in paths.items() for method in ops)
    app.add_middleware(ConditionalGetMiddleware)
    app.add_middleware(BodyCapMiddleware)
    app.add_middleware(RequestIdMiddleware)
    app.add_middleware(SecurityHeadersMiddleware)
    configure_logging()
    return app


def _storage(settings: Settings, signing_key: str) -> LocalStorage | SupabaseStorage:
    """Supabase Storage when it is configured (P8.8), else files under `data_dir`."""
    if settings.supabase_url and settings.supabase_secret_key:
        secret = settings.supabase_secret_key.get_secret_value()
        return SupabaseStorage(settings.supabase_url, secret, settings.supabase_bucket)
    return LocalStorage(settings.data_dir / "storage", signing_key)
