"""The Vercel entrypoint (P8.8): Vercel's Python runtime serves this module's `app`.

`pyproject.toml` points `[tool.vercel] entrypoint` here, because `app/main.py` holds a factory.
"""

from app.main import create_app

app = create_app()
