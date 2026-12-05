"""Local development in one command: `uv run python -m app.dev`.

Upgrades the database, then runs the worker in a child process and the API (port 8000, reload)
in this one. Ctrl+C stops both.
"""

import subprocess
import sys

import uvicorn


def main() -> None:
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    worker = subprocess.Popen([sys.executable, "-m", "app.worker"])
    try:
        uvicorn.run("app.main:create_app", factory=True, reload=True, port=8000)
    finally:
        worker.terminate()
        worker.wait()


if __name__ == "__main__":
    main()
