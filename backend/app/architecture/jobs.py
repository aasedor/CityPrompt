"""Separate queue. Only the trusted supervisor can launch the networkless Blender image."""

import asyncio
import logging
import math
import os
import subprocess
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

import httpx
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import async_session_factory, engine
from app.models.models import ApiUsageLog, Building, Project, User
from app.core.security import is_admin_or_above
from app.services import studio_budget as budget
from app.services.glb_import import inspect_glb, store_glb
from app.tasks.worker import celery_app

from .pipeline import ASSETS, MODES, Brief, BudgetExceeded, Cancelled, generate
from .provider import Astra, Design

QUEUE = "astra-architecture"
TASK = "cityprompt.architecture.build"


def limits():
    try:
        ceiling = int(os.getenv("ASTRA_BUILDING_CREDIT_CAP", "0"))
    except ValueError:
        return {}
    if (
        os.getenv("ASTRA_BUILDING_ENABLED") != "1"
        or not get_settings().openai_api_key
        or get_settings().classroom_release
        # The API admits jobs against the separate monthly building allowance.
        or (os.getenv("ASTRA_WORKER_BLENDER") != "1" and not budget.architecture_limit())
    ):
        return {}
    return {k: min(ceiling, amount) for k, (_, amount) in MODES.items() if ceiling >= amount}


@celery_app.task(name="cityprompt.architecture.probe", max_retries=0, time_limit=8)
def probe():
    """Exercise the same queue, supervisor and local image before reserving any credits."""
    modes = limits()
    if not modes:
        return {}
    try:
        if os.getenv("ASTRA_WORKER_BLENDER") == "1":
            from .host import check

            check()
            return modes
        subprocess.run(
            ["docker", "image", "inspect", os.getenv("ASTRA_BLENDER_IMAGE", "cityprompt-blender:pilot")],
            check=True,
            timeout=4,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        logging.getLogger(__name__).warning(
            "Astra Blender readiness failed (%s, exit %s)",
            type(exc).__name__,
            getattr(exc, "returncode", None),
        )
        return {}
    return modes


def worker_ready(quality, quote):
    """Send no user data. A busy, missing or misconfigured supervisor cannot create a hold."""
    try:
        result = celery_app.send_task(probe.name, queue=QUEUE, expires=8, retry=False)
        modes = result.get(timeout=6)
        result.forget()
        return isinstance(modes, dict) and modes.get(quality) == quote
    except Exception:
        return False


def now():
    return datetime.now(timezone.utc).timestamp()


def private(job_id, name):
    return f"architecture/{job_id}/{name}"


def put(key, payload, mime):
    from app.tasks.processing import _get_s3_client

    _get_s3_client().put_object(Bucket=get_settings().s3_bucket_name, Key=key, Body=payload, ContentType=mime)


def get(key):
    from app.tasks.processing import _get_s3_client

    stream = _get_s3_client().get_object(Bucket=get_settings().s3_bucket_name, Key=key)["Body"]
    try:
        return stream.read()
    finally:
        stream.close()


async def locked(db, key):
    return await db.get(ApiUsageLog, key, with_for_update=True, populate_existing=True)


def update(row, **fields):
    row.metadata_ = {
        **row.metadata_,
        "architecture": {**row.metadata_["architecture"], **fields, "updated": now()},
    }


async def settle(db, row, stage, usage, pending=False, message=None):
    if row.status != "held":
        return
    maximum = row.metadata_["maximum"]
    spent = math.ceil(sum(r["units"] for r in usage) / budget.CREDIT_UNITS)
    charged = min(spent, maximum) if stage == "ready" else 0
    row.input_tokens = sum(r["usage"]["input_tokens"] for r in usage)
    row.output_tokens = sum(r["usage"]["output_tokens"] for r in usage)
    row.credits_used = maximum if pending else spent
    row.status = "uncertain" if pending else "overrun" if spent > maximum else "charged" if spent else "failed"
    update(row, stage=stage, message=message, receipts=usage)
    row.metadata_ = {**row.metadata_, "studio_student_credits": charged}
    await budget.finish_design(db, row)


async def load_previous(db, project_id, user_id, source):
    model = await db.get(Building, uuid.UUID(source))
    if model and model.project_id == project_id:
        record = model.specifications or {}
        if str(user_id) == record.get("imported_glb", {}).get("uploaded_by") and "architecture" in record:
            arch = record["architecture"]
            job = uuid.UUID(arch["job"])
            original = await db.get(ApiUsageLog, job)
            if original and original.user_id == user_id and original.building_id == model.id:
                return Design.model_validate_json(await asyncio.to_thread(get, private(job, "recipe.json")))
    raise ValueError("Cannot find editable building")


def save_files(job_id, project_id, building_id, folder, brief):
    payload = (folder / ("district.glb" if brief.performance == "district" else "building.glb")).read_bytes()
    measurements = inspect_glb(payload, "metres")
    total = 0
    for name in ASSETS:
        data = (folder / name).read_bytes()
        total += len(data)
        put(private(job_id, name), data, "application/octet-stream")
    model = f"projects/{project_id}/models/{building_id}_imported.glb"
    thumb = f"projects/{project_id}/thumbnails/{building_id}-architecture.png"
    store_glb(model, payload)
    png = (folder / "corner.png").read_bytes()
    put(thumb, png, "image/png")
    return measurements, model, thumb, total + len(payload) + len(png)


async def run(job_id):
    provider = None
    async with async_session_factory() as db:
        row = await locked(db, job_id)
        if not row or row.status != "held" or row.operation != budget.PUBLIC_DESIGN:
            return
        data = row.metadata_.get("architecture", {})
        if data.get("stage") != "queued":
            return
        project_id = uuid.UUID(data["project"])
        user_id = row.user_id
        maximum = row.metadata_["maximum"]
        update(row, stage="analysing")
        await db.commit()

        async def notify(stage):
            current = await locked(db, job_id)
            if not current or current.status != "held" or current.metadata_["architecture"].get("cancel"):
                await db.rollback()
                raise Cancelled()
            progress = current.metadata_["architecture"]
            if (
                not stage
                and not (provider and len(provider.usage) != len(progress.get("receipts", [])))
                and now() - progress["updated"] < 15
            ):
                await db.commit()
                return
            update(
                current,
                stage=stage or progress["stage"],
                receipts=provider.usage if provider else [],
            )
            await db.commit()

        try:
            user = await db.get(User, user_id)
            if not user or not user.is_active or not is_admin_or_above(user):
                raise Cancelled()
            if os.getenv("ASTRA_WORKER_BLENDER") == "1":
                from .host import check

                await asyncio.to_thread(check)
            brief = Brief.model_validate_json(await asyncio.to_thread(get, private(job_id, "input.json")))
            if brief.research and os.getenv("ASTRA_BUILDING_RESEARCH") != "1":
                raise Cancelled()
            if limits().get(brief.quality) != maximum:
                raise BudgetExceeded()
            if not await db.scalar(select(Project.id).where(Project.id == project_id, Project.owner_id == user_id)):
                raise Cancelled()
            previous = await load_previous(db, project_id, user_id, brief.previous_id) if brief.previous_id else None
            await db.commit()
            refs = [
                (mime, await asyncio.to_thread(get, private(job_id, f"source-{i}")))
                for i, mime in enumerate(data["types"])
            ]
            async with httpx.AsyncClient(
                base_url="https://api.openai.com/v1/",
                timeout=150,
                follow_redirects=False,
                headers={"Authorization": "Bearer " + get_settings().openai_api_key},
            ) as client:
                provider = Astra(client, refs, maximum, notify, previous)
                with tempfile.TemporaryDirectory(prefix="cp-architecture-") as temp:
                    folder, design, report, review = await generate(brief, provider, Path(temp), notify)
                    building_id = uuid.uuid5(job_id, "building")
                    measurements, model, thumb, size = await asyncio.to_thread(
                        save_files, job_id, project_id, building_id, folder, brief
                    )
            row = await locked(db, job_id)
            if row.status != "held" or row.metadata_["architecture"].get("cancel"):
                raise Cancelled()
            if not await db.scalar(
                select(Project.id).where(Project.id == project_id, Project.owner_id == user_id).with_for_update()
            ):
                raise Cancelled()
            chosen = report["lod"] if brief.performance == "district" else report
            measurements.update(width_m=chosen["bounds_m"][0], depth_m=chosen["bounds_m"][1])
            db.add(
                Building(
                    id=building_id,
                    project_id=project_id,
                    name=design.name,
                    generation_engine="imported_glb",
                    generation_status="completed",
                    model_url=f"/api/v1/files/{model}",
                    preview_url=f"/api/v1/files/{thumb}",
                    preview_status="completed",
                    height_meters=measurements["height_meters"],
                    floor_count=design.dimensions.storeys,
                    specifications={
                        "imported_glb": {
                            **measurements,
                            "filename": "building.glb",
                            "uploaded_by": str(user_id),
                        },
                        "architecture": {
                            "job": str(job_id),
                            "version": design.version,
                            "body_dimensions": design.dimensions.model_dump(),
                        },
                    },
                )
            )
            await db.flush()
            row.building_id = building_id
            update(
                row,
                score=review["score"],
                duration_s=review["total_seconds"],
                stored_bytes=size,
                performance=report["target"],
            )
            await settle(db, row, "ready", provider.usage)
            return
        except Cancelled:
            stage, message = "cancelled", "Generation cancelled."
        except BudgetExceeded:
            stage, message = (
                "failed",
                "The cost limit is too low for this set of references. Try fewer images.",
            )
        except (ValueError, StopIteration):
            stage, message = (
                "failed",
                "The design did not pass validation. Check the dimensions and references.",
            )
        except Exception:
            stage, message = (
                "failed",
                "The generation service could not complete this model. Check the job before submitting again.",
            )
        await db.rollback()
        row = await locked(db, job_id)
        pending = bool(provider and provider.pending)
        if pending:
            message = "The provider charge needs reconciliation. Your credit hold is still pending."
        if row and row.status == "held":
            await settle(db, row, stage, provider.usage if provider else [], pending, message)


@celery_app.task(name=TASK, ignore_result=True, max_retries=0, soft_time_limit=1750, time_limit=1800)
def process(key: str):
    async def once():
        try:
            await run(uuid.UUID(key))
        finally:
            await engine.dispose()

    asyncio.run(once())
