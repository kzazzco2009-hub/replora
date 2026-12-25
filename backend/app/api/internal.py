"""Internal routes for the serverless worker (P8.8 spike). Not part of the API contract.

Vercel has no long-running worker, so each node is a request. `POST /api/internal/worker/step`
runs one job (one node, P8.3) and, when it did one, starts the next step before it returns; the
chain ends when no job is due. `GET /api/internal/boot` says whether this process is cold.
`WORKER_SECRET` guards both; without it they answer 404. `GET /api/internal/cron/housekeep` is
Vercel's cron (P19.3), guarded the same way by `CRON_SECRET`.
"""

import hmac
import logging
import os
import time
import urllib.request
from typing import Annotated

from fastapi import APIRouter, Header, Request
from pydantic import SecretStr

from app.api.problem import ProblemError
from app.housekeeping import housekeep
from app.worker import work_once

logger = logging.getLogger(__name__)
BOOTED = time.monotonic()
_boot_calls = [0]

router = APIRouter(prefix="/api/internal", tags=["internal"], include_in_schema=False)
Secret = Annotated[str | None, Header(alias="X-Worker-Secret")]


def _guard(request: Request, secret: str | None) -> None:
    _check(request.app.state.settings.worker_secret, secret)


def _check(expected: SecretStr | None, secret: str | None) -> None:
    if (
        expected is None
        or secret is None
        or not hmac.compare_digest(secret.encode(), expected.get_secret_value().encode())
    ):
        raise ProblemError(404, "NOT_FOUND", "Not found")


@router.post("/worker/step")
def step(request: Request, secret: Secret = None) -> dict:
    """Run one due job, then start the next step (fire and forget)."""
    _guard(request, secret)
    state = request.app.state
    worked = work_once(state.sessions, state.storage, state.clock)
    if worked:
        next_step(secret)
    return {"worked": worked}


@router.get("/cron/housekeep")
def cron(request: Request, authorization: Annotated[str | None, Header()] = None) -> dict:
    """P19.3: the scheduled jobs, then the D9 safety net: kick the node chain in its own request
    (a step with nothing due does nothing), so a stopped chain restarts."""
    settings = request.app.state.settings
    scheme, _, token = (authorization or "").partition(" ")
    _check(settings.cron_secret, token if scheme == "Bearer" else None)
    state = request.app.state
    counts = housekeep(state.sessions, state.storage, settings, state.mailer, state.clock())
    if settings.worker_secret is not None:
        next_step(settings.worker_secret.get_secret_value())
    return {"housekeeping": counts}


@router.get("/boot")
def boot(request: Request, secret: Secret = None) -> dict:
    """`cold` is true on this process's first call: the cold-start measurement reads it."""
    _guard(request, secret)
    _boot_calls[0] += 1
    return {"cold": _boot_calls[0] == 1, "process_seconds": round(time.monotonic() - BOOTED, 3)}


def next_step(secret: str) -> None:
    """Ask the deployment for the next step. Locally (no `VERCEL_URL`) the worker process chains."""
    host = os.environ.get("VERCEL_URL")
    if not host:
        return
    headers = {"X-Worker-Secret": secret}
    if bypass := os.environ.get("VERCEL_AUTOMATION_BYPASS_SECRET"):
        headers["x-vercel-protection-bypass"] = bypass
    url = f"https://{host}/api/internal/worker/step"
    request = urllib.request.Request(url, data=b"", method="POST", headers=headers)
    try:
        urllib.request.urlopen(request, timeout=1)  # noqa: S310 (our own deployment)
    except TimeoutError:
        pass  # started: the next step runs on its own
    except OSError as error:  # not started; this step already ran, so it still succeeds
        logger.warning("next worker step not started: %s", error)
