"""Local development in one command: `uv run python -m app.dev`.

Upgrades the database, then runs the worker in a child process and the API (port 8000, reload)
in this one. Ctrl+C stops both.
"""

import subprocess
import sys
from pathlib import Path

import uvicorn
from sqlalchemy import make_url

from app.config import Settings


def make_db_folder(database_url: str) -> None:
    """SQLite won't create its file's folder, and a fresh clone has no `.data/`."""
    url = make_url(database_url)
    if url.get_backend_name() == "sqlite" and url.database:
        Path(url.database).parent.mkdir(parents=True, exist_ok=True)


def main() -> None:
    make_db_folder(Settings().database_url)
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    worker = subprocess.Popen([sys.executable, "-m", "app.worker"])
    try:
        uvicorn.run("app.main:create_app", factory=True, reload=True, port=8000)
    finally:
        worker.terminate()
        worker.wait()


if __name__ == "__main__":
    main()
