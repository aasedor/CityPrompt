"""One credit reservation, two independent spheres, no automatic paid retries."""

import asyncio
from base64 import b64decode
from datetime import datetime, timezone
import hashlib
import time

from fastapi import HTTPException
import httpx
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import check_project_permission
from app.models.models import Project
from app.schemas.documentary360 import (
    COUNT,
    Context,
    DIRECTIONS,
    FOV,
    INDEX,
    MAX_VIEWS,
    PARTS,
    DocumentaryRequest,
    quote,
)
from app.services.documentary_stitch import CONTEXT_FOV, EDIT_EDGE, assemble, decode_edit, wider_references
from app.services.documentary_geography import LICENCE, brief, load_geography
from app.services.render_attempt_storage import write_evidence
from app.services.image_model_availability import get_image_model_availability
from app.services.render_trial import reserve_trial_slot

DOCUMENTARY = (
    f"Documentary architectural photograph. Render the exact square {FOV}-degree rectilinear view "
    "in the supplied 3D source. This is one overlapping perspective from a stationary panorama. "
    "Keep the exact camera, lens, silhouettes, spacing, facade openings, road and rail alignment, "
    "shorelines, ground, sky boundary and skyline, including at the edges. Do not crop, level, zoom, "
    "warp, correct perspective, draw panorama seams or create a collage. No invented buildings, "
    "trees, people, vehicles, signs or landmarks. Retain all visible design elements and material "
    "colours. Natural documentary daylight, neutral white balance, soft shadows, subtle reflections, "
    "unchanged sky. "
)
INSTRUCTION = DOCUMENTARY + (
    "Enhance only the proposal's surfaces. Leave all surrounding buildings, "
    "parking, distant walls and the horizon exactly as in the source. Never add water or a shoreline. "
    "No captions, diagrams, map overlays or stylized effects."
)


async def lock_gallery(db, project_id):
    project = await db.scalar(
        select(Project).where(Project.id == project_id).with_for_update().execution_options(populate_existing=True)
    )
    if not project:
        raise HTTPException(404, "Project not found")
    if len((project.metadata_ or {}).get(INDEX, [])) >= MAX_VIEWS:
        raise HTTPException(409, "This project has reached its 360° storage limit.")
    return project


async def admit(db, attempt, context: Context):
    project = await lock_gallery(db, attempt.project_id)
    # A bounded project trial must authorize all images, not just one job.
    for i in range(quote(context)[0]):
        reserve_trial_slot(
            project,
            attempt.user_id,
            "image",
            f"{attempt.idempotency_key}:{i}",
            attempt.request_sha256,
        )


def instruction(index, contextual=False, *, tiles=False):
    direction = DIRECTIONS[index // 2]
    if tiles:
        scene = (
            "Existing conditions only. Keep the site as shown. Do not add a proposed design."
            if index % 2
            else "Include every visible element of the proposal and its real surroundings."
        )
        return (
            "Render IMAGE 1 ONLY. Image 2 is a wider view at the same eye and bearing. Use it only to "
            "identify surfaces cut off at the edges. Never expand, reframe or import offscreen content. "
            f"{DOCUMENTARY}Render the entire visible scene, including the Google 3D tiles. Resolve blurry "
            "building facades, roofs, streets, pavement, parked vehicles and planting into photographic "
            "materials and lighting in place. Preserve their exact footprints, heights and occlusions. "
            "Keep dry land dry. Never turn walls, roofs, glare or distant ground into water. Preserve "
            "uncertain details as captured. No labels or overlays. "
            f"{scene} The camera looks straight {direction}. Preserve that axis."
        )
    prompt = f"{INSTRUCTION} The camera looks straight {direction}. Preserve that axis."
    if not contextual:
        return prompt
    return (
        f"Edit IMAGE 1 ONLY. Image 2 is a wider {CONTEXT_FOV}-degree view at the same eye and orientation. "
        "Image 3 looks straight down over the pin, north at the top. Both are context references only. "
        "Use them to identify buildings, roads, parking and land cover in ambiguous areas, including "
        "reflections and gaps. Never import features beyond image 1, aerial perspective or a wider lens. "
        "If uncertain, retain the exact pixels from image 1. " + prompt
    )


async def edit(client, attempt, source, index, references: tuple[bytes, ...] = (), *, geography=None):
    prompt = instruction(index, bool(references), tiles=len(references) == 1)
    facts = (geography or {}).get(DIRECTIONS[index // 2]) if index < 8 else None
    if facts:
        prompt += " " + brief(facts)
    target = ("source.jpg", source, "image/jpeg")
    files: dict[str, tuple] | list[tuple[str, tuple]]
    files = {"image[]": target}
    if references:
        files = [
            ("image[]", target),
            ("image[]", ("wide.jpg", references[0], "image/jpeg")),
        ]
        if len(references) == 2:
            files.append(("image[]", ("overhead.jpg", references[1], "image/jpeg")))
    started = time.monotonic()
    response = await client.post(
        "https://api.openai.com/v1/images/edits",
        data={
            "model": attempt.model,
            "n": "1",
            "quality": "high",
            "output_format": "png",
            "size": f"{EDIT_EDGE}x{EDIT_EDGE}",
            "prompt": prompt,
        },
        files=files,
    )
    if response.status_code != 200:
        # Never log provider bodies, request headers or the user's source imagery.
        await write_evidence(attempt, f"documentary-{index}", {"status": response.status_code})
        raise ValueError("Documentary provider rejected a direction")
    body = response.json()
    encoded = body["data"][0]["b64_json"]
    raw = b64decode(encoded, validate=True)
    await write_evidence(
        attempt,
        f"documentary-{index}",
        {
            "model": attempt.model,
            "prompt": prompt,
            **({"geography": facts, "geography_source": LICENCE} if facts else {}),
            "request_id": response.headers.get("x-request-id"),
            "seconds": round(time.monotonic() - started, 3),
            "usage": body.get("usage"),
            "source_sha256": hashlib.sha256(source).hexdigest(),
            "context_sha256": [hashlib.sha256(ref).hexdigest() for ref in references or ()],
            "output_sha256": hashlib.sha256(raw).hexdigest(),
            "image_base64": encoded,
        },
    )
    await asyncio.to_thread(decode_edit, raw)
    return raw


def store_frames(prefix, data, thumbnail_size):
    from app.api.v1.files import _s3_client

    client = _s3_client()
    try:
        for ext, body, mime in [
            (".bin", data, "application/octet-stream"),
            (".jpg", data[:thumbnail_size], "image/jpeg"),
        ]:
            client.put_object(
                Bucket=get_settings().s3_bucket_name,
                Key=prefix + ext,
                Body=body,
                ContentType=mime,
            )
    finally:
        client.close()


async def run_documentary(req: DocumentaryRequest, user, db, *, attempt):
    from app.api.v1.direct_3d_render import _reserve_direct_render

    settings = get_settings()
    if not settings.direct_3d_jobs_enabled or not settings.direct_3d_images_enabled or not settings.openai_api_key:
        raise HTTPException(503, "Documentary 360° rendering is unavailable.")
    if attempt.model != req.model or req.project_id != attempt.project_id:
        raise HTTPException(409, "The saved 360° request changed.")
    await check_project_permission(req.project_id, user, db, required="editor")
    sources = await asyncio.to_thread(req.validated_sources)
    context = req.capture.context
    edits, credits = quote(context)
    tiles = context == "wide-tiles-1"
    references: dict[int, tuple[bytes, ...]] = {}
    geography = {}
    if tiles:
        if not settings.documentary_360_tiles_enabled:
            raise HTTPException(409, "Full-scene 360° rendering is disabled on the image worker.")
        if settings.documentary_360_geography_enabled:
            geography = await load_geography(req.capture.longitude, req.capture.latitude)
        # A wider view may only see the six images of its own sphere.
        for side in (0, 1):
            wide = await asyncio.to_thread(wider_references, sources, side=side)
            references.update({2 * i + side: (frame,) for i, frame in enumerate(wide)})
    elif context == "wide-overhead-1":
        if not settings.documentary_360_context_enabled:
            raise HTTPException(409, "360° context support is disabled on the image worker.")
        wide = await asyncio.to_thread(wider_references, sources)
        references = {2 * i: (frame, sources[PARTS]) for i, frame in enumerate(wide)}
    availability = await get_image_model_availability(settings.openai_api_key)
    if not any(m["id"] == req.model and m["available"] is True for m in availability["models"]):
        raise HTTPException(503, "Could not verify Sunburst access. No 360° credits were charged.")
    await lock_gallery(db, req.project_id)
    reservation = await _reserve_direct_render(
        db,
        user,
        token_cost=credits,
        daily_cap=settings.render_global_daily_token_cap,
        prompt=f"360° Documentary · {edits} {'full-scene' if tiles else 'proposal'} edits",
        project_id=req.project_id,
        model=req.model,
        attempt=attempt,
    )
    # A confirmed pair uses both members of each direction. A proposal-only job uses even indices.
    # Finish each wave before submitting another. Keep uncertain provider costs in the daily cap.
    indices = range(0, COUNT, 1 if tiles else 2)
    rendered = []
    async with httpx.AsyncClient(
        headers={"Authorization": f"Bearer {settings.openai_api_key}"},
        timeout=160.0,
    ) as client:
        for start in range(0, edits, 3):
            wave = await asyncio.gather(
                *(
                    edit(client, attempt, sources[i], i, references.get(i, ()), geography=geography)
                    for i in indices[start : start + 3]
                ),
                return_exceptions=True,
            )
            for result in wave:
                if isinstance(result, BaseException):
                    raise result
                rendered.append(result)
    data, sizes = await asyncio.to_thread(assemble, rendered, req.capture, sources[:PARTS])
    identity = hashlib.sha256(data).hexdigest()
    prefix = f"projects/{req.project_id}/views360/{attempt.id}/{identity}"
    await asyncio.to_thread(store_frames, prefix, data, sizes[0])
    # Publish and mark completed in the same transaction. A failed upload,
    # lost permission or interrupted commit cannot leave a partial gallery item.
    await db.refresh(attempt, with_for_update=True)
    if attempt.status != "running":
        raise HTTPException(409, "This 360° attempt is no longer active.")
    await check_project_permission(req.project_id, user, db, required="editor")
    project = await lock_gallery(db, req.project_id)
    saved = {
        **req.capture.model_dump(exclude={"accepted_credits", "sizes", "source_fov"}, exclude_none=True),
        "id": str(attempt.id),
        "identity": identity,
        "model": req.model,
        "sizes": sizes,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "image_url": f"/api/v1/files/{prefix}.jpg",
        "frames_url": f"/api/v1/files/{prefix}.bin",
    }
    meta = project.metadata_ or {}
    if geography:
        saved["attribution"] = " · ".join(filter(None, [saved.get("attribution"), LICENCE]))
        saved["geography"] = geography
    project.metadata_ = {**meta, INDEX: [saved, *meta.get(INDEX, [])]}
    reservation.prompt_preview = (
        f"[360° Documentary] {edits} {'full-scene' if tiles else 'proposal'} edits · {attempt.id}"
    )
    reservation.output_image_key = prefix + ".jpg"
