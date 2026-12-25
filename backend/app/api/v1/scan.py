"""P16.4: what a run's `ocr` step read, beside the page it read (docs/ocr_review_design.md)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Request, Response
from sqlalchemy.orm import Session

from app.api.problem import ERROR_RESPONSES, NOT_FOUND_RESPONSE
from app.api.session import database
from app.api.v1.outputs import produced
from app.api.v1.scan_models import Scan, ScanLine, ScanPage
from app.auth.access import not_found
from app.core.engine.store import Data
from app.core.workflow import Node
from app.db import models as m
from app.db.engine_state import load_run
from app.db.repos import get, scoped
from app.ocr.lines import LOW_CONFIDENCE
from app.ops.document import Document
from app.ops.ocr_adapter import page_image
from app.ops.page_jpeg import page_jpeg
from app.storage.verified import read_verified

router = APIRouter(
    prefix="/workspaces/{ws_id}/runs/{run_id}/scan",
    tags=["scan"],
    responses=ERROR_RESPONSES | NOT_FOUND_RESPONSE,
)
JPEG = {"image/jpeg": {"schema": {"type": "string", "format": "binary"}}}


def scan_text(session: Session, ws_id: UUID, run_id: UUID) -> tuple[Node, m.Artifact]:
    """The run's `ocr` node (a plan has at most one) and the text it made, or 404."""
    made = produced(session, ws_id, run_id)
    for node in load_run(session, ws_id, run_id).definition.nodes:
        if node.operation.id == "ocr" and (node.id, "text") in made:
            return node, made[node.id, "text"]
    raise not_found()


@router.get("", name="get")
def get_scan(ws_id: UUID, run_id: UUID, request: Request) -> Scan:
    """The text the run's `ocr` step read, line by line. 404 without a finished `ocr` step."""
    with database(request)() as session:
        node, text = scan_text(session, ws_id, run_id)
        empty = _pages_without_text(session, ws_id, run_id, node.id)
    content = read_verified(request.app.state.storage, text.storage_key, text.sha256)
    pages: dict[int, list[ScanLine]] = {page: [] for page in empty}
    for block in Document.from_data(Data(content, text.format, text.source)).blocks:
        line = ScanLine(line=block["line"], text=block["text"], confidence=block["confidence"])
        pages.setdefault(block["page"], []).append(line)
    return Scan(language=node.params.get("language", "ar"), low_confidence=LOW_CONFIDENCE,
                pages=[ScanPage(page=n, lines=pages[n]) for n in sorted(pages)])  # fmt: skip


def _pages_without_text(session: Session, ws_id: UUID, run_id: UUID, node_id: str) -> list[int]:
    """The document has no block for an empty page; the step's warning names them all."""
    query = scoped(m.RunNode, ws_id).where(m.RunNode.run_id == run_id, m.RunNode.node_id == node_id)
    return [page for warning in session.scalars(query).one().warnings
            if warning["code"] == "OCR_PAGES_WITHOUT_TEXT"
            for page in warning["params"]["pages"]]  # fmt: skip


def _read_file(session: Session, ws_id: UUID, text: m.Artifact) -> m.Artifact:
    """The bytes the `ocr` step read (its input), while the user still keeps the file; or 404."""
    read = get(session, m.Artifact, ws_id, UUID(text.lineage["parents"][0]))
    if read is None or get(session, m.File, ws_id, UUID(read.source["file_id"])) is None:
        raise not_found()
    return read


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
    with database(request)() as session:
        _, text = scan_text(session, ws_id, run_id)
        read = _read_file(session, ws_id, text)
    content = read_verified(request.app.state.storage, read.storage_key, read.sha256)
    image = page_image(content, read.format, page)
    if image is None:
        raise not_found()
    return Response(page_jpeg(image), media_type="image/jpeg",
                    headers={"Cache-Control": "private, no-store"})  # fmt: skip
