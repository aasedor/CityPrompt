"""
Model Library API endpoints.

Save, browse, and reuse AI-generated 3D models across buildings and projects.
"""

import uuid
from hashlib import sha256
from io import BytesIO
from typing import Annotated, Literal

import boto3
from botocore.config import Config
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from PIL import Image
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    check_project_permission,
    require_auth,
    visible_project_ids,
)
from app.models.models import ApiUsageLog, Building, ModelLibraryEntry, Project, User
from app.services.residual_landscape import (
    lock_residual_landscape_project,
    mark_linked_community_3d_stale,
)
from app.schemas.schemas import (
    ModelLibraryApplyRequest,
    ModelLibraryResponse,
    ModelLibrarySaveRequest,
)

router = APIRouter()
settings = get_settings()
MAX_IMPORTED_REFERENCE_BYTES = 2 * 1024 * 1024


def _normalize_reference_png(data: bytes) -> bytes:
    """Decode a bounded PNG and store only its pixels."""
    try:
        with Image.open(BytesIO(data), formats=["PNG"]) as original:
            if min(original.size) < 16 or max(original.size) > 2048 or getattr(original, "n_frames", 1) != 1:
                raise HTTPException(422, "Choose a single-frame PNG between 16 and 2048 pixels per side.")
            has_alpha = "A" in original.getbands() or "transparency" in original.info
            image = original.convert("RGBA" if has_alpha else "RGB")
            image.info.clear()
            output = BytesIO()
            image.save(output, format="PNG")
            return output.getvalue()
    except (Image.DecompressionBombError, OSError, ValueError) as exc:
        raise HTTPException(422, "Choose a readable PNG reference image.") from exc


@router.get("/projects/{project_id}/studio-quote")
async def studio_quote(
    project_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
    kind: Literal["building", "park"] = "building",
):
    from app.services import studio_budget, studio_interpreter

    park = kind == "park"
    if not studio_interpreter.enabled(user, park=park):
        return {"enabled": False}
    await check_project_permission(project_id, user, db, required="editor")
    project = await db.get(Project, project_id)
    public = bool(studio_budget.public_limit(park=park))
    state = await (studio_budget.public_budget(db, user, park=park) if public else studio_budget.budget(db, user))
    funded = state.pop("class_available") >= studio_interpreter.MAX_CREDITS
    return {
        **state,
        "enabled": True,
        "funded": funded,
        "maximum": studio_interpreter.MAX_CREDITS,
        "progress_available": True,
        "save_to_library": project is not None and project.owner_id == user.id,
        "form_choice": True,
        "sculpt_available": True,
        "building_match": get_settings().studio_astra_model == "gpt-6.3-astra",
        "park_generation": True,
        "park_landscape": True,
        "park_research_available": get_settings().studio_astra_model == "gpt-6.3-astra",
        "public_credits": public,
        "revision_available": True,
        "research_available": not public and get_settings().studio_astra_model == "gpt-6.3-astra",
        "reverse_available": not public and bool(getattr(get_settings(), "studio_vision_api_key", "")),
        "model": get_settings().studio_astra_model,
    }


@router.get("/projects/{project_id}/studio-progress/{request_id}")
async def studio_progress(
    project_id: uuid.UUID,
    request_id: uuid.UUID,
    response: Response,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Only expose a coarse stage. The submission remains the only source of results and billing."""
    from app.services import studio_budget, studio_interpreter

    response.headers["Cache-Control"] = "private, no-store"
    await check_project_permission(project_id, user, db, required="editor")
    row = await db.get(ApiUsageLog, studio_interpreter.design_id(user.id, request_id))
    # The upload may still be in flight. Do not distinguish a missing hold from a foreign one.
    if (
        row is None
        or row.user_id != user.id
        or row.operation not in (studio_budget.PUBLIC_DESIGN, studio_budget.DESIGN)
        or (row.metadata_ or {}).get("project_id") != str(project_id)
    ):
        return {"stage": "preparing"}
    if row.status != "held":
        return {"stage": "finishing"}
    if row.metadata_.get("research") and not row.metadata_.get("design_started"):
        return {"stage": "references" if "search_calls" in row.metadata_ else "research"}
    return {"stage": "design"}


@router.post("/projects/{project_id}/studio-suggestion")
async def studio_suggestion(
    project_id: uuid.UUID,
    request_id: Annotated[uuid.UUID, Form()],
    maximum: Annotated[int, Form()],
    design: Annotated[str, Form(max_length=8192)],
    model: Annotated[str, Form(max_length=48)] = "gpt-6.3-astra",
    brief: Annotated[str, Form(max_length=900)] = "",
    photos: Annotated[list[UploadFile] | None, File()] = None,
    suggest_form: Annotated[bool, Form()] = False,
    sculpt: Annotated[bool, Form()] = False,
    building_match: Annotated[bool, Form()] = False,
    estimate: Annotated[str, Form(max_length=32)] = "",
    landscape: Annotated[bool, Form()] = False,
    park_outline: Annotated[str | None, Form(max_length=2048)] = None,
    park_context: Annotated[str | None, Form(max_length=16384)] = None,
    research: Annotated[bool, Form()] = False,
    reverse: Annotated[bool, Form()] = False,
    target: Annotated[str | None, Form(max_length=256)] = None,
    marked_view: Annotated[UploadFile | None, File()] = None,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    from app.services.studio_interpreter import interpret

    await check_project_permission(project_id, user, db, required="editor")
    return await interpret(
        db,
        user,
        project_id,
        request_id,
        design,
        brief,
        photos or [],
        maximum,
        model,
        suggest_form=suggest_form,
        sculpt=sculpt,
        building_match=building_match,
        estimate=estimate,
        landscape=landscape,
        park_outline=park_outline,
        park_context=park_context,
        research=research,
        reverse=reverse,
        target=target,
        marked_view=marked_view,
    )


@router.post("/projects/{project_id}/import-glb", status_code=201)
async def import_glb(
    project_id: uuid.UUID,
    file: UploadFile = File(...),
    name: str = Form("", max_length=120),
    units: str = Form("metres"),
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
    target_height_m: float | None = Form(None, ge=0.25, le=500),
    studio_design: Annotated[str | None, Form(max_length=8192)] = None,
):
    from app.services.glb_import import MAX_GLB_BYTES, inspect_glb, store_glb
    from app.services.user_generated_models import generated_entry

    await check_project_permission(project_id, user, db, required="editor")
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if not filename.lower().endswith(".glb"):
        raise HTTPException(422, "Choose a .glb building model.")
    payload = await file.read(MAX_GLB_BYTES + 1)
    measurements = await run_in_threadpool(inspect_glb, payload, units, target_height_m)
    if studio_design is not None:
        from app.services.studio_design import checked_building

        try:
            measurements = checked_building(studio_design, measurements)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    building_id = uuid.uuid4()
    key = f"projects/{project_id}/models/{building_id}_imported.glb"
    try:
        await run_in_threadpool(store_glb, key, payload)
    except Exception as exc:
        raise HTTPException(503, "The model could not be saved. Keep this window open and try again.") from exc
    building = Building(
        id=building_id,
        project_id=project_id,
        name=name.strip() or filename[:-4][:120] or "Imported building",
        generation_engine="imported_glb",
        generation_status="completed",
        model_url=f"/api/v1/files/{key}",
        height_meters=measurements["height_meters"],
        floor_count=measurements.get("studio_design", {}).get("storeys"),
        specifications={"imported_glb": {**measurements, "filename": filename[:255], "uploaded_by": str(user.id)}},
    )
    db.add(building)
    await db.flush()
    await db.commit()
    return generated_entry(building)


@router.put("/buildings/{building_id}/reference-image")
async def put_imported_model_reference(
    building_id: uuid.UUID,
    file: UploadFile = File(...),
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Set the private picker reference for a completed GLB import."""
    from app.tasks.processing import _upload_to_storage

    result = await db.execute(
        select(Building)
        .join(Project, Building.project_id == Project.id)
        .where(
            Building.id == building_id,
            Project.owner_id == user.id,
            Building.generation_engine == "imported_glb",
            Building.generation_status == "completed",
            Building.model_url.isnot(None),
        )
        .with_for_update(of=Building)
    )
    building = result.scalar_one_or_none()
    if building is None:
        raise HTTPException(404, "Imported model not found.")
    data = await file.read(MAX_IMPORTED_REFERENCE_BYTES + 1)
    if len(data) > MAX_IMPORTED_REFERENCE_BYTES:
        raise HTTPException(413, "Reference images must be 2 MB or smaller.")
    image = await run_in_threadpool(_normalize_reference_png, data)
    digest = sha256(image).hexdigest()
    key = f"projects/{building.project_id}/thumbnails/{building.id}-{digest}.png"
    try:
        await run_in_threadpool(_upload_to_storage, key, image, "image/png")
    except Exception as exc:
        raise HTTPException(503, "The reference image could not be saved. Please retry.") from exc
    building.preview_url = f"/api/v1/files/{key}"
    building.preview_status = "completed"
    return {"preview_url": building.preview_url, "sha256": digest}


@router.get("/user-generated")
async def list_user_generated(user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)):
    from app.services.user_generated_models import generated_entry, is_user_generated

    result = await db.execute(
        select(Building)
        .join(Project, Building.project_id == Project.id)
        .where(Project.owner_id == user.id, Building.generation_status == "completed", Building.model_url.isnot(None))
        .order_by(Building.created_at.desc())
    )
    return [
        generated_entry(building)
        for building in result.scalars().all()
        if building.model_url and is_user_generated(building)
    ]


def _get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name=settings.s3_region,
        config=Config(signature_version="s3v4"),
    )


def _copy_s3_object(source_url: str, dest_key: str) -> str:
    """Copy an S3 object to a new key, return the new URL."""
    s3 = _get_s3_client()
    bucket = settings.s3_bucket_name

    # Extract source key from URL
    url_parts = source_url.split(f"/{bucket}/", 1)
    if len(url_parts) != 2:
        raise ValueError(f"Cannot parse S3 key from URL: {source_url}")
    source_key = url_parts[1]

    s3.copy_object(
        Bucket=bucket,
        CopySource={"Bucket": bucket, "Key": source_key},
        Key=dest_key,
        ContentType="model/gltf-binary",
    )
    return f"{settings.s3_endpoint_url}/{bucket}/{dest_key}"


@router.post("/buildings/{building_id}/save", response_model=ModelLibraryResponse)
async def save_to_library(
    building_id: uuid.UUID,
    req: ModelLibrarySaveRequest,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Save a building's AI-generated 3D model to the model library."""
    result = await db.execute(select(Building).where(Building.id == building_id))
    building = result.scalar_one_or_none()
    if not building:
        raise HTTPException(status_code=404, detail="Building not found")
    await check_project_permission(building.project_id, user, db)
    if not building.model_url:
        raise HTTPException(status_code=400, detail="Building has no 3D model to save")

    # Copy model file to library storage
    entry_id = uuid.uuid4()
    library_key = f"library/{user.id}/{entry_id}.glb"
    try:
        library_url = _copy_s3_object(building.model_url, library_key)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to copy model: {e}")

    # Copy LOD variants
    lod_urls = None
    if building.lod_urls:
        lod_urls = {}
        for lod_level, lod_source_url in building.lod_urls.items():
            lod_key = f"library/{user.id}/{entry_id}_lod{lod_level}.glb"
            try:
                lod_urls[lod_level] = _copy_s3_object(lod_source_url, lod_key)
            except Exception:
                pass  # Skip LODs that fail to copy

    entry = ModelLibraryEntry(
        id=entry_id,
        owner_id=user.id,
        source_building_id=building.id,
        source_project_id=building.project_id,
        name=req.name,
        description=req.description,
        category=req.category,
        tags=req.tags,
        model_url=library_url,
        lod_urls=lod_urls,
        generation_prompt=building.generation_prompt,
        generation_engine=building.generation_engine,
        architectural_style=building.architectural_style,
    )

    db.add(entry)
    await db.flush()
    await db.refresh(entry)

    return entry


@router.get("/items", response_model=list[ModelLibraryResponse])
async def list_library(
    category: str | None = Query(None, description="Filter by category"),
    search: str | None = Query(None, description="Search name, description, tags"),
    include_public: bool = Query(True, description="Include public models from other users"),
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """List models in the library. Shows own models + public models."""
    query = select(ModelLibraryEntry)

    if include_public:
        query = query.where(
            or_(
                ModelLibraryEntry.owner_id == user.id,
                ModelLibraryEntry.is_public == True,  # noqa: E712
            )
        )
    else:
        query = query.where(ModelLibraryEntry.owner_id == user.id)

    if category:
        query = query.where(ModelLibraryEntry.category == category)

    if search:
        pattern = f"%{search}%"
        query = query.where(
            or_(
                ModelLibraryEntry.name.ilike(pattern),
                ModelLibraryEntry.description.ilike(pattern),
                ModelLibraryEntry.generation_prompt.ilike(pattern),
            )
        )

    query = query.order_by(ModelLibraryEntry.created_at.desc())
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/items/{item_id}", response_model=ModelLibraryResponse)
async def get_library_item(
    item_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Get a specific model library entry."""
    result = await db.execute(select(ModelLibraryEntry).where(ModelLibraryEntry.id == item_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="Library item not found")
    if entry.owner_id != user.id and not entry.is_public:
        raise HTTPException(status_code=403, detail="Not authorized to view this model")
    return entry


@router.post("/items/{item_id}/apply", response_model=dict)
async def apply_library_model(
    item_id: uuid.UUID,
    req: ModelLibraryApplyRequest,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Apply a library model to a building (copies the model file)."""
    # Get library entry
    result = await db.execute(select(ModelLibraryEntry).where(ModelLibraryEntry.id == item_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="Library item not found")
    if entry.owner_id != user.id and not entry.is_public:
        raise HTTPException(status_code=403, detail="Not authorized to use this model")

    # Get target building
    building_id = uuid.UUID(req.building_id)
    result = await db.execute(select(Building).where(Building.id == building_id))
    building = result.scalar_one_or_none()
    if not building:
        raise HTTPException(status_code=404, detail="Target building not found")

    # Verify user has edit access to the target project
    proj_result = await db.execute(select(Project).where(Project.id == building.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id:
        from app.models.models import ProjectShare

        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == building.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized to edit this building")

    # Copy model to the building's project storage
    dest_key = f"projects/{building.project_id}/models/{building.id}_ai.glb"
    try:
        new_url = _copy_s3_object(entry.model_url, dest_key)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to copy model: {e}")

    # Copy LOD variants
    new_lod_urls = None
    if entry.lod_urls:
        new_lod_urls = {}
        for lod_level, lod_source_url in entry.lod_urls.items():
            lod_dest_key = f"projects/{building.project_id}/models/{building.id}_lod{lod_level}.glb"
            try:
                new_lod_urls[lod_level] = _copy_s3_object(lod_source_url, lod_dest_key)
            except Exception:
                pass

    # The object copies are external and can run without holding the project
    # row. Serialize only the viewer-authoritative DB swap with paid Direct
    # preflight, then invalidate any compiled zone that mounted the old model.
    await lock_residual_landscape_project(db, building.project_id)
    await db.refresh(building)
    building.model_url = new_url
    building.lod_urls = new_lod_urls
    building.generation_status = "completed"
    building.generation_engine = entry.generation_engine
    building.generation_prompt = entry.generation_prompt
    building.architectural_style = entry.architectural_style
    await mark_linked_community_3d_stale(
        db,
        project_id=building.project_id,
        building_id=building.id,
        reason=("Linked generated building model changed; rebuild Community 3D " "before Direct rendering."),
    )

    # Increment use count
    entry.use_count = (entry.use_count or 0) + 1

    await db.flush()

    return {
        "status": "applied",
        "building_id": str(building.id),
        "model_url": new_url,
        "library_item_id": str(entry.id),
    }


@router.put("/items/{item_id}", response_model=ModelLibraryResponse)
async def update_library_item(
    item_id: uuid.UUID,
    name: str | None = None,
    description: str | None = None,
    category: str | None = None,
    tags: list[str] | None = None,
    is_public: bool | None = None,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Update a library entry's metadata."""
    result = await db.execute(select(ModelLibraryEntry).where(ModelLibraryEntry.id == item_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="Library item not found")
    if entry.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Only the owner can edit this model")

    if name is not None:
        entry.name = name
    if description is not None:
        entry.description = description
    if category is not None:
        entry.category = category
    if tags is not None:
        entry.tags = tags
    if is_public is not None:
        entry.is_public = is_public

    await db.flush()
    await db.refresh(entry)
    return entry


@router.post("/bulk-import", response_model=dict)
async def bulk_import_to_library(
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Import all existing AI-generated models into the library.

    Finds every building with a completed model_url that isn't already
    in the library and copies it in.
    """
    # Get all buildings with completed models
    result = await db.execute(
        select(Building).where(
            Building.project_id.in_(visible_project_ids(user)),
            Building.model_url.isnot(None),
            Building.generation_status == "completed",
        )
    )
    buildings = result.scalars().all()

    # Get existing library entries to avoid duplicates
    existing = await db.execute(
        select(ModelLibraryEntry.source_building_id).where(
            ModelLibraryEntry.owner_id == user.id,
        )
    )
    existing_ids = {row for row in existing.scalars().all() if row is not None}

    imported = 0
    skipped = 0

    for building in buildings:
        if building.id in existing_ids:
            skipped += 1
            continue

        entry_id = uuid.uuid4()
        library_key = f"library/{user.id}/{entry_id}.glb"

        try:
            library_url = _copy_s3_object(building.model_url, library_key)
        except Exception:
            skipped += 1
            continue

        # Copy LOD variants
        lod_urls = None
        if building.lod_urls:
            lod_urls = {}
            for lod_level, lod_source_url in building.lod_urls.items():
                lod_key = f"library/{user.id}/{entry_id}_lod{lod_level}.glb"
                try:
                    lod_urls[lod_level] = _copy_s3_object(lod_source_url, lod_key)
                except Exception:
                    pass

        name = building.name or building.generation_prompt or "Imported Model"
        if len(name) > 255:
            name = name[:252] + "..."

        entry = ModelLibraryEntry(
            id=entry_id,
            owner_id=user.id,
            source_building_id=building.id,
            source_project_id=building.project_id,
            name=name,
            description=building.generation_prompt,
            category="other",
            tags=[],
            model_url=library_url,
            lod_urls=lod_urls,
            generation_prompt=building.generation_prompt,
            generation_engine=building.generation_engine,
            architectural_style=building.architectural_style,
        )
        db.add(entry)
        imported += 1

    await db.flush()

    return {
        "status": "done",
        "imported": imported,
        "skipped": skipped,
        "total_buildings_with_models": len(buildings),
    }


@router.delete("/items/{item_id}", status_code=204)
async def delete_library_item(
    item_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Delete a model from the library."""
    result = await db.execute(select(ModelLibraryEntry).where(ModelLibraryEntry.id == item_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="Library item not found")
    if entry.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Only the owner can delete this model")

    # Delete S3 objects
    try:
        s3 = _get_s3_client()
        bucket = settings.s3_bucket_name
        url_parts = entry.model_url.split(f"/{bucket}/", 1)
        if len(url_parts) == 2:
            s3.delete_object(Bucket=bucket, Key=url_parts[1])
        if entry.lod_urls:
            for lod_url in entry.lod_urls.values():
                parts = lod_url.split(f"/{bucket}/", 1)
                if len(parts) == 2:
                    s3.delete_object(Bucket=bucket, Key=parts[1])
    except Exception:
        pass  # Don't fail deletion if S3 cleanup fails

    await db.delete(entry)


@router.get("/archetype-previews", response_model=dict)
async def archetype_previews(
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Return buildings with preview thumbnails grouped by archetype ID.

    Scans completed buildings that have both a preview_url and an archetype ID
    stored in their specifications. Returns a dict mapping archetype_id to a
    list of {id, name, preview_url, model_url} objects (max 4 per archetype).
    """

    result = await db.execute(
        select(Building)
        .where(
            Building.project_id.in_(visible_project_ids(user)),
            Building.preview_url.isnot(None),
            Building.model_url.isnot(None),
            Building.generation_status == "completed",
            Building.specifications.isnot(None),
        )
        .order_by(Building.created_at.desc())
    )
    buildings = result.scalars().all()

    archetype_map: dict[str, list[dict]] = {}
    for b in buildings:
        specs = b.specifications or {}
        # The archetype_id stored during zone creation follows the
        # format "{seed_id}_front_day" — extract the seed portion.
        raw_id = specs.get("development_archetype_id", "") or ""
        archetype_id = raw_id.replace("_front_day", "") if raw_id else ""
        if not archetype_id:
            # Try the subcategory as fallback
            archetype_id = specs.get("development_subcategory", "") or ""
        if not archetype_id:
            continue

        if archetype_id not in archetype_map:
            archetype_map[archetype_id] = []

        if len(archetype_map[archetype_id]) >= 4:
            continue

        archetype_map[archetype_id].append(
            {
                "id": str(b.id),
                "name": b.name,
                "preview_url": b.preview_url,
                "model_url": b.model_url,
                "project_id": str(b.project_id) if b.project_id else None,
            }
        )

    return archetype_map
