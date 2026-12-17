"""Paid Documentary generation. Saved views, including old two-style packages, are immutable."""

from base64 import b64encode
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import check_project_permission, require_auth
from app.models.models import Project, User
from app.models.render_attempt import RenderAttempt
from app.schemas.documentary360 import (
    Context,
    INDEX,
    MAX_BYTES,
    STYLE,
    Capture,
    DocumentaryRequest,
    quote,
)
from app.services.render_attempts import describe_attempt, submit_attempt

router = APIRouter()


@router.get("/{project_id}/views360")
async def list_views(project_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)):
    await check_project_permission(project_id, user, db)
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return (project.metadata_ or {}).get(INDEX, [])


@router.get("/{project_id}/views360/render-status")
async def render_status(
    project_id: uuid.UUID,
    response: Response,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Recover even when the browser closed before receiving the upload acknowledgement."""
    response.headers["Cache-Control"] = "private, no-store"
    await check_project_permission(project_id, user, db)
    settings = get_settings()
    recent = await db.scalar(
        select(RenderAttempt)
        .where(
            RenderAttempt.project_id == project_id,
            RenderAttempt.user_id == user.id,
            RenderAttempt.style == STYLE,
        )
        .order_by(RenderAttempt.created_at.desc())
        .limit(1)
    )
    mode: Context = None
    if settings.documentary_360_tiles_enabled:
        mode = "wide-tiles-1"
    elif settings.documentary_360_context_enabled:
        mode = "wide-overhead-1"
    edits, credits = quote(mode)
    return {
        "enabled": bool(
            settings.direct_3d_jobs_enabled and settings.direct_3d_images_enabled and settings.openai_api_key
        ),
        "credits": credits,
        "edits": edits,
        **({"context": mode} if mode else {}),
        **({"geography": True} if mode == "wide-tiles-1" and settings.documentary_360_geography_enabled else {}),
        "latest": describe_attempt(recent) if recent else None,
    }


@router.put("/{project_id}/views360/{view_id}", status_code=202)
async def submit_view(
    project_id: uuid.UUID,
    view_id: uuid.UUID,
    manifest: str = Form(..., max_length=16384),
    frames: UploadFile = File(...),
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    await check_project_permission(project_id, user, db, required="editor")
    try:
        capture = Capture.model_validate_json(manifest)
    except ValidationError as exc:
        # A stale free-capture client must never trigger a charge.
        raise HTTPException(422, "Refresh City Prompt and confirm a Documentary 360° render.") from exc
    settings = get_settings()
    if (capture.context == "wide-tiles-1") != settings.documentary_360_tiles_enabled or (
        capture.context == "wide-overhead-1" and not settings.documentary_360_context_enabled
    ):
        raise HTTPException(409, "360° reference mode changed. Refresh before confirming.")
    if (frames.size or 0) > MAX_BYTES or sum(capture.sizes) > MAX_BYTES:
        raise HTTPException(413, "360° capture is too large")
    data = await frames.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "360° capture is too large")
    request = DocumentaryRequest(project_id=project_id, capture=capture, sources=b64encode(data).decode("ascii"))
    return describe_attempt(await submit_attempt(db, user, request, str(view_id)))
