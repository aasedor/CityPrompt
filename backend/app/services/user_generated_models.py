"""Private discovery and explicit reuse of completed student-generated models."""

import logging
import math
import uuid
from urllib.parse import unquote, urlsplit

import boto3
from botocore.config import Config
from fastapi import HTTPException
from geoalchemy2.shape import to_shape
from shapely.errors import GEOSException
from shapely.geometry import Polygon
from sqlalchemy import or_, select
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.models.models import Building, Project

logger = logging.getLogger(__name__)


def is_user_generated(building: Building) -> bool:
    specs = building.specifications or {}
    reused = specs.get("user_generated_model") or {}
    if reused:
        return reused.get("catalogue_entry") is True
    return bool(
        specs.get("imported_glb") or specs.get("photo_generation") or building.generation_engine in ("meshy", "tripo")
    )


def source_footprint_dimensions(building: Building) -> tuple[float, float] | None:
    """Use the original plot's oriented envelope as the first placement size."""
    if building.footprint is None:
        return None
    try:
        footprint = to_shape(building.footprint).convex_hull
        if footprint.is_empty or not hasattr(footprint, "exterior"):
            return None
        center = footprint.centroid
        east = 111320 * math.cos(math.radians(center.y))
        local = Polygon(
            [((lon - center.x) * east, (lat - center.y) * 111320) for lon, lat in footprint.exterior.coords]
        )
        corners = list(local.minimum_rotated_rectangle.exterior.coords)
        dimensions = sorted(
            math.hypot(corners[i + 1][0] - corners[i][0], corners[i + 1][1] - corners[i][1]) for i in range(2)
        )
        if dimensions[0] < 2 or dimensions[1] > 100 or not all(map(math.isfinite, dimensions)):
            return None
        return round(dimensions[0], 2), round(dimensions[1], 2)
    except (TypeError, ValueError, AttributeError, GEOSException):
        return None


def generated_entry(building: Building) -> dict:
    specs = building.specifications or {}
    references = (specs.get("photo_generation") or {}).get("reference_keys") or []
    preview = (specs.get("user_generated_model") or {}).get("preview_url")
    imported = specs.get("imported_glb") or {}
    if imported and building.preview_url:
        preview = building.preview_url
    dimensions = (
        (imported["width_m"], imported["depth_m"])
        if imported.get("width_m") and imported.get("depth_m")
        else source_footprint_dimensions(building)
    )
    return {
        "id": str(building.id),
        "project_id": str(building.project_id),
        "name": building.name or "My generated building",
        "preview_url": preview or (f"/api/v1/files/{references[0]}" if references else building.preview_url),
        "model_url": building.model_url,
        "floor_count": building.floor_count,
        "height_meters": float(building.height_meters or 6),
        "width_m": dimensions[0] if dimensions else 12,
        "depth_m": dimensions[1] if dimensions else 16,
        "size_estimated": dimensions is None,
        "source_kind": "imported_glb" if imported else "generated",
        **({"studio_design": imported["studio_design"]} if imported.get("studio_design") else {}),
    }


def copy_generated_file(source: str, destination: str) -> str:
    settings = get_settings()
    url = urlsplit(source)
    endpoint = urlsplit(settings.s3_endpoint_url)
    if not url.netloc and url.path.startswith("/api/v1/files/"):
        key = unquote(url.path[len("/api/v1/files/") :])
    elif url.netloc == endpoint.netloc and url.path.startswith(f"/{settings.s3_bucket_name}/"):
        key = unquote(url.path[len(settings.s3_bucket_name) + 2 :])
    else:
        raise HTTPException(
            status_code=422, detail="This model needs to be saved to City Prompt storage before it can be reused."
        )
    client = boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name=settings.s3_region,
        config=Config(signature_version="s3v4"),
    )
    client.copy_object(
        Bucket=settings.s3_bucket_name, CopySource={"Bucket": settings.s3_bucket_name, "Key": key}, Key=destination
    )
    return f"/api/v1/files/{destination}"


async def attach_generated_model(db, zone, user, source_id):
    """Called within normal zone creation, including its fit checks and transaction."""
    if zone.zone_type != "building":
        raise HTTPException(status_code=422, detail="User generated models need a building footprint.")
    try:
        source_id = uuid.UUID(str(source_id))
    except ValueError:
        raise HTTPException(status_code=422, detail="Choose a valid user generated model.") from None
    result = await db.execute(
        select(Building)
        .join(Project, Building.project_id == Project.id)
        .where(
            Building.id == source_id, or_(Project.owner_id == user.id, Project.id == getattr(zone, "project_id", None))
        )
    )
    source = result.scalar_one_or_none()
    if not source or not is_user_generated(source):
        raise HTTPException(status_code=404, detail="This user generated model is not in your account.")
    if source.generation_status != "completed" or not source.model_url:
        raise HTTPException(
            status_code=409, detail="This model is still being prepared. Try again when it is complete."
        )
    building_id = uuid.uuid4()
    key = f"projects/{zone.project_id}/models/{building_id}_user.glb"
    try:
        model_url = await run_in_threadpool(copy_generated_file, source.model_url, key)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="The saved model could not be copied. Your new placement was not saved; please retry.",
        ) from exc
    preview_url = None
    if (
        source.generation_engine == "imported_glb"
        and source.preview_status == "completed"
        and source.preview_url
        and source.preview_url.startswith(f"/api/v1/files/projects/{source.project_id}/thumbnails/")
    ):
        reference_key = f"projects/{zone.project_id}/thumbnails/{building_id}.png"
        try:
            preview_url = await run_in_threadpool(copy_generated_file, source.preview_url, reference_key)
        except Exception:
            logger.warning("Could not copy the reference for building %s", source.id, exc_info=True)
    building = Building(
        id=building_id,
        project_id=zone.project_id,
        name=source.name,
        footprint=zone.geometry,
        model_url=model_url,
        preview_url=preview_url,
        preview_status="completed" if preview_url else None,
        generation_status="completed",
        generation_engine=source.generation_engine,
        height_meters=source.height_meters,
        floor_count=source.floor_count,
        floor_height_meters=source.floor_height_meters,
        specifications={
            "user_generated_model": {
                "version": 1,
                "source_building_id": str(source.id),
                "catalogue_entry": False,
                "model_url": model_url,
            },
            **(
                {"imported_glb": (source.specifications or {})["imported_glb"]}
                if (source.specifications or {}).get("imported_glb")
                else {}
            ),
        },
    )
    db.add(building)
    await db.flush()
    zone.building_id = building.id
    zone.building_ids = [str(building.id)]
    zone.name = source.name
    properties = {
        **(zone.properties or {}),
        "user_generated_source_id": str(source.id),
        "native_plot_axes": True,
        "height": float(source.height_meters or 6),
    }
    studio = ((source.specifications or {}).get("imported_glb") or {}).get("studio_design")
    if studio:
        properties["studio_design"] = studio
    else:
        properties.pop("studio_design", None)
    if (source.specifications or {}).get("imported_glb") and source.floor_count is None:
        properties.pop("floor_count", None)
        properties.pop("floors", None)
    else:
        properties.update(floor_count=source.floor_count or 2, floors=source.floor_count or 2)
    zone.properties = properties
    return building


def has_user_generated_binding(zone, building) -> bool:
    marker = (building.specifications or {}).get("user_generated_model") if building else None
    return bool(
        marker
        and building.generation_status == "completed"
        and building.model_url
        and marker.get("source_building_id") == (zone.properties or {}).get("user_generated_source_id")
        and marker.get("model_url") == building.model_url
    )
