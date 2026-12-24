"""API v1, mounted at `/api/v1`."""

from fastapi import APIRouter, Depends

from app.api.csrf import protect
from app.api.v1 import (
    auth,
    drafts,
    files,
    health,
    operations,
    outputs,
    runs,
    scan,
    workflows,
    workspaces,
)
from app.auth.access import authorize

router = APIRouter(prefix="/api/v1", dependencies=[Depends(protect), Depends(authorize)])
router.include_router(health.router)
router.include_router(auth.router)
router.include_router(workspaces.router)
router.include_router(files.router)
router.include_router(operations.operations)
router.include_router(operations.limits)
router.include_router(drafts.templates)
router.include_router(drafts.drafts)
router.include_router(runs.router)
router.include_router(outputs.router)
router.include_router(scan.router)
router.include_router(workflows.router)
