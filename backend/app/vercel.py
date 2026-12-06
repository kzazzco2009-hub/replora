"""The Vercel entrypoint (P8.8): Vercel's Python runtime serves this module's `app`.

`pyproject.toml` points `[tool.vercel] entrypoint` here, because `app/main.py` holds a factory.
"""

from app.auth.mail import mailer_of
from app.config import Settings
from app.main import create_app

settings = Settings()
app = create_app(settings, mailer_of(settings))
