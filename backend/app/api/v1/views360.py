"""Immutable paired views. The project row owns the index, private storage owns the pixels."""

from datetime import datetime, timezone
import hashlib
from io import BytesIO
import json
import logging
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.v1.files import _s3_client
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import check_project_permission, require_auth
from app.models.models import Project, User

router = APIRouter()
logger = logging.getLogger(__name__)
MAX_BYTES = 48 * 1024 * 1024
MAX_VIEWS = 60
INDEX = "saved_views360"


class Capture(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    version: Literal[1]
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)
    elevation: float = Field(ge=-12000, le=12000)
    altitude: float = Field(ge=1, le=1500)
    bearing: float = Field(ge=0, lt=360)
    span: float = Field(ge=24, le=30000)
    style: Literal["documentary", "isometric"]
    design: str = Field(pattern=r"^[0-9a-f]{64}$")
    attribution: str = Field(max_length=3000)
    # Thumbnail, six cube faces and 24 orbit frames. Each direction is
    # proposed first and independently unmasked existing conditions second.
    sizes: list[int] = Field(min_length=61, max_length=61)


def validate_frames(data: bytes, sizes: list[int]) -> None:
    if len(sizes) != 61 or len(data) > MAX_BYTES or sum(sizes) != len(data) or min(sizes) < 100:
        raise HTTPException(422, "Incomplete 360° view")
    offset = 0
    for index, length in enumerate(sizes):
        expected = (400, 300) if index == 0 else (1536, 1536) if index <= 12 else (1440, 1080)
        frame = data[offset : offset + length]
        offset += length
        try:
            with Image.open(BytesIO(frame), formats=["JPEG"]) as image:
                if image.size != expected or not frame.endswith(b"\xff\xd9"):
                    raise ValueError("Frame dimensions")
                image.load()
        except (OSError, ValueError, Image.DecompressionBombError) as exc:
            raise HTTPException(422, "Invalid 360° frame") from exc


def delete_frames(prefix: str) -> None:
    """Best effort: an orphaned object is harmless once the index no longer lists it."""
    client = _s3_client()
    try:
        for ext in (".bin", ".jpg"):
            try:
                client.delete_object(Bucket=get_settings().s3_bucket_name, Key=prefix + ext)
            except Exception:  # Storage cleanup must not undo a committed delete.
                logger.warning("Could not delete 360 view object %s%s", prefix, ext, exc_info=True)
    finally:
        client.close()


def store_frames(prefix: str, data: bytes, thumbnail_size: int) -> None:
    client = _s3_client()
    try:
        for ext, body, mime in [
            (".bin", data, "application/octet-stream"),
            (".jpg", data[:thumbnail_size], "image/jpeg"),
        ]:
            client.put_object(Bucket=get_settings().s3_bucket_name, Key=prefix + ext, Body=body, ContentType=mime)
    finally:
        client.close()


async def _index(project_id: uuid.UUID, db: AsyncSession, lock: bool = False):
    query = select(Project).where(Project.id == project_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    project = (await db.execute(query)).scalar_one_or_none()
    if not project:
        raise HTTPException(404, "Project not found")
    return project, list((project.metadata_ or {}).get(INDEX, []))


@router.get("/{project_id}/views360")
async def list_views(project_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)):
    await check_project_permission(project_id, user, db)
    _, items = await _index(project_id, db)
    return items


def existing(items, view_id, identity):
    for item in items:
        if item["id"] == str(view_id):
            if item["identity"] != identity:
                raise HTTPException(409, "This view is already saved. Generate a new version.")
            return item
    if len(items) >= MAX_VIEWS:
        raise HTTPException(409, "This project has reached its 360° storage limit.")
    return None


@router.put("/{project_id}/views360/{view_id}")
async def save_view(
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
        raise HTTPException(422, "Invalid camera or frame list") from exc
    if (frames.size or 0) > MAX_BYTES or sum(capture.sizes) > MAX_BYTES:
        raise HTTPException(413, "360° capture is too large")
    data = await frames.read(MAX_BYTES + 1)
    values = capture.model_dump()
    digest = hashlib.sha256(json.dumps(values, sort_keys=True).encode())
    digest.update(data)
    identity = digest.hexdigest()
    _, items = await _index(project_id, db)
    if result := existing(items, view_id, identity):
        return result
    await run_in_threadpool(validate_frames, data, capture.sizes)
    # Content-addressed uploads cannot overwrite a different concurrent attempt.
    prefix = f"projects/{project_id}/views360/{view_id}/{identity}"
    await run_in_threadpool(store_frames, prefix, data, capture.sizes[0])
    project, items = await _index(project_id, db, lock=True)
    if result := existing(items, view_id, identity):
        return result
    result = {
        **values,
        "id": str(view_id),
        "identity": identity,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "image_url": f"/api/v1/files/{prefix}.jpg",
        "frames_url": f"/api/v1/files/{prefix}.bin",
    }
    project.metadata_ = {**(project.metadata_ or {}), INDEX: [result, *items]}
    await db.flush()
    return result


FILES = "/api/v1/files/"


@router.delete("/{project_id}/views360/{view_id}", status_code=204)
async def delete_view(
    project_id: uuid.UUID,
    view_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Remove a saved view and its frames. Repeating the request is harmless."""
    await check_project_permission(project_id, user, db, required="editor")
    project, items = await _index(project_id, db, lock=True)
    removed = [item for item in items if item["id"] == str(view_id)]
    if removed:
        project.metadata_ = {**(project.metadata_ or {}), INDEX: [item for item in items if item not in removed]}
        await db.commit()
        # Only this view's own content-addressed objects, never a path taken on trust.
        own = f"projects/{project_id}/views360/{view_id}/"
        for item in removed:
            url = str(item.get("frames_url", ""))
            prefix = url.removeprefix(FILES).removesuffix(".bin")
            if url.startswith(FILES + own) and url.endswith(".bin") and "/" not in prefix.removeprefix(own):
                await run_in_threadpool(delete_frames, prefix)
    return Response(status_code=204)
