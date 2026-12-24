"""P16.4: what a run's `ocr` step read, beside the page it read (docs/ocr_review_design.md)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Request, Response

from app.api.problem import ERROR_RESPONSES, NOT_FOUND_RESPONSE, not_implemented
from app.api.v1.scan_models import Scan

router = APIRouter(
    prefix="/workspaces/{ws_id}/runs/{run_id}/scan",
    tags=["scan"],
    responses=ERROR_RESPONSES | NOT_FOUND_RESPONSE,
)
JPEG = {"image/jpeg": {"schema": {"type": "string", "format": "binary"}}}


@router.get("", name="get")
def get_scan(ws_id: UUID, run_id: UUID, request: Request) -> Scan:
    """The text the run's `ocr` step read, line by line. 404 without a finished `ocr` step."""
    raise not_implemented()


@router.get(
    "/pages/{page}/image",
    name="image",
    response_class=Response,
    responses={200: {"content": JPEG, "description": "The page as the OCR engine saw it"}},
)
def get_page_image(
    ws_id: UUID, run_id: UUID, page: Annotated[int, Path(ge=1, le=20)], request: Request
) -> Response:
    """The page, upright, as a JPEG. 404 when it has no image or its file was deleted."""
    raise not_implemented()
