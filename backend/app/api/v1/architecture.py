"""Owner-only architectural model requests. Polling and downloads survive a service rollback."""

import asyncio
import hashlib
import io
import os
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from PIL import Image, ImageOps
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.architecture import jobs
from app.architecture.pipeline import ASSETS, Brief
from app.core.database import get_db
from app.core.security import is_admin_or_above, require_auth
from app.models.models import ApiUsageLog, Building, Project, User
from app.services import studio_budget
from app.services.user_generated_models import generated_entry

router = APIRouter()
LIMIT = 8 * 1024 * 1024


def sanitize(blob, mode):
    if not blob or len(blob) > LIMIT:
        raise ValueError()
    try:
        with Image.open(io.BytesIO(blob), formats=["JPEG", "PNG", "WEBP"]) as img:
            if min(img.size) < 64 or img.width * img.height > 20000000 or getattr(img, "n_frames", 1) != 1:
                raise ValueError()
            img = ImageOps.exif_transpose(img).convert("RGBA")
            img.thumbnail((2400, 2400))
            clean = Image.new("RGB", img.size, "white")
            clean.paste(img, mask=img.getchannel("A"))
            out = io.BytesIO()
            clean.save(out, "JPEG", quality=94)
            return "image/jpeg", out.getvalue()
    except (Image.DecompressionBombError, OSError, ValueError) as exc:
        raise ValueError() from exc


async def owner(
    project: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    if not user.is_active or not is_admin_or_above(user):
        raise HTTPException(403, "This building pilot is restricted to administrators.")
    if not await db.scalar(select(Project.id).where(Project.id == project, Project.owner_id == user.id)):
        raise HTTPException(404, "Project unavailable.")
    return user


def authorize(row, user, project):
    if (
        not row
        or row.user_id != user.id
        or row.operation != studio_budget.PUBLIC_DESIGN
        or ((row.metadata_ or {}).get("architecture", {}).get("project") != str(project))
    ):
        raise HTTPException(404, "Generation unavailable.")
    return row


async def details(db, row):
    data = row.metadata_["architecture"]
    result = {k: data.get(k) for k in ("stage", "message", "score", "duration_s", "performance", "cancel")}
    result.update(
        id=row.id,
        maximum=row.metadata_["maximum"],
        charged=row.metadata_.get("studio_student_credits"),
        pending=row.status == "uncertain",
        estimated_api_usd=sum(item["units"] for item in data.get("receipts", [])) / 10_000_000,
        created=row.created_at,
    )
    if row.building_id and data["stage"] == "ready":
        building = await db.get(Building, row.building_id)
        if building and str(building.project_id) == data["project"]:
            result["model"] = generated_entry(building)
    return result


@router.get("/{project}/jobs")
async def history(
    project: uuid.UUID,
    response: Response,
    user: User = Depends(owner),
    db: AsyncSession = Depends(get_db),
):
    response.headers["Cache-Control"] = "private, no-store"
    rows = await db.scalars(
        select(ApiUsageLog)
        .where(
            ApiUsageLog.operation == studio_budget.PUBLIC_DESIGN,
            ApiUsageLog.user_id == user.id,
            ApiUsageLog.metadata_["architecture"]["project"].astext == str(project),
        )
        .order_by(ApiUsageLog.created_at.desc())
        .limit(20)
    )
    budget = await studio_budget.public_budget(db, user, architecture=True)
    budget["remaining"] = budget.pop("class_available")
    return {
        "budget": budget,
        "modes": jobs.limits() if studio_budget.architecture_limit() else {},
        "research": os.getenv("ASTRA_BUILDING_RESEARCH") == "1",
        "jobs": [await details(db, row) for row in rows],
    }


@router.post("/{project}/jobs", status_code=202)
async def submit(
    project: uuid.UUID,
    request_id: uuid.UUID = Form(...),
    quote: int = Form(...),
    brief: str = Form(..., max_length=16000),
    files: list[UploadFile] = File(default=[]),
    user: User = Depends(owner),
    db: AsyncSession = Depends(get_db),
):
    key = uuid.uuid5(user.id, f"architecture/{project}/{request_id}")
    existing = await db.get(ApiUsageLog, key)
    if existing:
        return await details(db, authorize(existing, user, project))
    try:
        parsed = Brief.model_validate_json(brief)
        if parsed.mode != "modify" and (parsed.previous_id or parsed.catalogue):
            raise ValueError()
        if parsed.mode == "modify":
            if not parsed.catalogue.strip() and not parsed.previous_id:
                raise ValueError()
            if parsed.previous_id:
                await jobs.load_previous(db, project, user.id, parsed.previous_id)
        if parsed.mode in ("modify", "description") and (not parsed.description.strip() or files):
            raise ValueError()
        if parsed.mode in ("photograph", "drawings") and not files:
            raise ValueError()
        if len(files) > 6:
            raise ValueError()
        if parsed.research and os.getenv("ASTRA_BUILDING_RESEARCH") != "1":
            raise ValueError()
    except ValueError as exc:
        raise HTTPException(422, "Check the selected mode, source and dimensions.") from exc
    maximum = jobs.limits().get(parsed.quality) if studio_budget.architecture_limit() else None
    if not maximum or quote != maximum:
        raise HTTPException(409, "Creation is off or the estimate changed. Refresh first.")
    refs = []
    total = 0
    for upload in files:
        blob = await upload.read(LIMIT + 1)
        total += len(blob)
        if total > 2 * LIMIT:
            raise HTTPException(413, "Use at most 16 MB of references.")
        try:
            refs.append(await asyncio.to_thread(sanitize, blob, parsed.mode))
        except ValueError as exc:
            raise HTTPException(
                422,
                "Use a JPEG, PNG or WebP image up to 8 MB per file.",
            ) from exc
    try:
        ready = await asyncio.wait_for(asyncio.to_thread(jobs.worker_ready, parsed.quality, maximum), timeout=8)
    except TimeoutError:
        ready = False
    if not ready:
        raise HTTPException(503, "Blender is busy or unavailable. No credits held. Please try again later.")
    row = await studio_budget.reserve_public(
        db,
        user,
        maximum,
        key,
        {
            "architecture": {
                "project": str(project),
                "stage": "queued",
                "updated": jobs.now(),
                "types": [m for m, _ in refs],
                "hashes": [hashlib.sha256(blob).hexdigest() for _, blob in refs],
            }
        },
    )
    # reserve_public serializes admission with a transaction-scoped advisory lock.
    # Reject concurrent jobs across all admins, rolling back the tentative reservation.
    if await db.scalar(
        select(ApiUsageLog.id)
        .where(
            ApiUsageLog.id != key,
            ApiUsageLog.status == "held",
            ApiUsageLog.operation == studio_budget.PUBLIC_DESIGN,
            ApiUsageLog.metadata_["architecture"]["project"].astext.is_not(None),
        )
        .limit(1)
    ):
        await db.rollback()
        raise HTTPException(409, "Another building is in progress. No credits held.")
    await db.flush()
    try:
        await asyncio.to_thread(
            jobs.put,
            jobs.private(key, "input.json"),
            parsed.model_dump_json().encode(),
            "application/json",
        )
        for index, (mime, blob) in enumerate(refs):
            await asyncio.to_thread(jobs.put, jobs.private(key, f"source-{index}"), blob, mime)
    except Exception as exc:
        await db.rollback()
        raise HTTPException(503, "Private storage unavailable. No credits held.") from exc
    await db.commit()
    try:
        await asyncio.to_thread(
            jobs.celery_app.send_task,
            jobs.TASK,
            args=[str(key)],
            queue=jobs.QUEUE,
            task_id=str(key),
            retry=False,
        )
    except Exception:
        row = await jobs.locked(db, key)
        if row.status == "held" and row.metadata_["architecture"]["stage"] == "queued":
            await jobs.settle(
                db,
                row,
                "failed",
                [],
                message="Queue unavailable. No charge. Please retry.",
            )
    return await details(db, row)


@router.post("/{project}/jobs/{key}/cancel")
async def cancel(
    project: uuid.UUID,
    key: uuid.UUID,
    user: User = Depends(owner),
    db: AsyncSession = Depends(get_db),
):
    row = authorize(await jobs.locked(db, key), user, project)
    if row.status == "held":
        data = row.metadata_["architecture"]
        if data["stage"] == "queued":
            await jobs.settle(db, row, "cancelled", [])
        elif jobs.now() - data["updated"] > 1950:
            await jobs.settle(
                db,
                row,
                "failed",
                data.get("receipts", []),
                True,
                "Worker lost. Hold pending reconciliation.",
            )
        else:
            jobs.update(row, cancel=True)
            await db.commit()
    return await details(db, row)


@router.get("/{project}/jobs/{key}/files/{name}")
async def asset(
    project: uuid.UUID,
    key: uuid.UUID,
    name: str,
    user: User = Depends(owner),
    db: AsyncSession = Depends(get_db),
):
    row = authorize(await db.get(ApiUsageLog, key), user, project)
    if name not in ASSETS or row.metadata_["architecture"]["stage"] != "ready":
        raise HTTPException(404)
    content = await asyncio.to_thread(jobs.get, jobs.private(key, name))
    return Response(
        content,
        media_type="application/octet-stream",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
