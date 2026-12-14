"""
Site Zone management API endpoints.
"""

import logging
import hashlib
import json
import math
import re
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from geoalchemy2.elements import WKTElement
from geoalchemy2.functions import ST_CoveredBy
from geoalchemy2.shape import to_shape
from pydantic import BaseModel
from shapely import wkt
from shapely.geometry import Polygon
from shapely.validation import explain_validity
from app.services.native_parks import plan_native_park
from app.services.public_realm_lego import plan_public_realm_zone_recipe, PublicRealmPlanningError
from app.services.native_brt import validate_brt_properties, validate_brt_ground, is_native_brt
from app.services.native_tram import validate_tram_properties, validate_tram_ground, is_native_tram
from app.services.catalogue_fit import validate_fit
from app.services.custom_street_section import validate_custom_street
from app.services.studio_design import check_studio_revision, validate_studio_zone
from app.services.native_specialist_streets import (
    validate_specialist_properties,
    validate_specialist_ground,
    is_native_specialist,
)
from app.services.elevated_rail import validate_rail_overlap
from app.services.community_3d_scope import community_3d_building_overlaps
from app.services.public_road_connection import public_road_connection_fits
from app.services.public_road_context import fetch_public_road_context
from app.services.site_engine import local_metric_transformer, project_geometry
from sqlalchemy import desc, func as sa_func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.core.database import get_db
from app.core.security import (
    check_project_read_access,
    get_current_user,
    is_admin_or_above,
    require_auth,
)
from app.services.road_source import prepare_road_update
from app.models.models import (
    Building,
    Project,
    ProjectShare,
    SiteZone,
    UrbanDnaScenario,
    UrbanDnaSnapshot,
    User,
    ZoneHistory,
)
from app.schemas.schemas import (
    ApplyLayoutRequest,
    BuildingResponse,
    LayoutPreviewResponse,
    OSMContextResponse,
    RegenerateLayoutRequest,
    SiteLayoutResponse,
    SiteLayoutOption,
    SiteMassingResponse,
    SiteZoneCreate,
    SiteZoneResponse,
    SiteZoneUpdate,
    ZoneSnapshotRestoreRequest,
    ZoneSnapshotRestoreResponse,
    ZoneHistoryResponse,
    ZoneHistoryListResponse,
)
from app.api.v1.buildings import _building_to_response
from app.services.generation_queue import queue_ai_generation_task
from app.services.layout_planner import LayoutPlanner
from app.services.osm_context import OSMContextFetcher
from app.services.plan_boundary_identity import (
    PLAN_BOUNDARY_RESTORE_STATE_KEY,
    plan_boundary_fingerprint,
)
from app.services.residual_landscape import (
    community_3d_kind_for_source,
    community_3d_source_hash,
    lock_residual_landscape_project,
    mark_community_3d_stale,
    mark_residual_landscape_stale,
)

logger = logging.getLogger(__name__)

router = APIRouter()

_PLAN_BOUNDARY_STALE_MESSAGE = "Site boundary changed; regenerate Site DNA and master-plan scenarios."
_PLAN_BOUNDARY_RESTORE_SCHEMA_VERSION = 1


def _open_ring(coordinates: list[list[float]] | None) -> list[list[float]]:
    ring = [list(point[:2]) for point in (coordinates or []) if len(point) >= 2]
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring.pop()
    return ring


def _coordinates_materially_changed(
    before: list[list[float]] | None,
    after: list[list[float]] | None,
    *,
    tolerance: float = 1e-9,
) -> bool:
    """True when a boundary edit changes geometry, ignoring the closing point."""
    left = _open_ring(before)
    right = _open_ring(after)
    if len(left) != len(right):
        return True
    return any(abs(a[0] - b[0]) > tolerance or abs(a[1] - b[1]) > tolerance for a, b in zip(left, right))


def _validated_polygon_coordinates(raw_coordinates) -> list[list[float]]:
    """Normalize a polygon ring and reject geometry PostGIS cannot use safely.

    Clicking the first vertex is a natural way to finish a polygon. Globe
    raycasts can return that closing click a few centimetres away from the
    original coordinate, leaving a tiny self-intersecting sliver. Treat a
    near-closing final vertex as closure, but reject every material
    self-intersection instead of persisting geometry that later crashes the
    master planner.
    """
    cleaned: list[list[float]] = []
    for candidate in raw_coordinates or []:
        if not isinstance(candidate, (list, tuple)) or len(candidate) < 2:
            continue
        try:
            lng = float(candidate[0])
            lat = float(candidate[1])
        except (TypeError, ValueError):
            continue
        if not (-180 <= lng <= 180 and -90 <= lat <= 90):
            continue
        if not cleaned or abs(lng - cleaned[-1][0]) > 1e-7 or abs(lat - cleaned[-1][1]) > 1e-7:
            cleaned.append([lng, lat])

    # A last click near the first vertex means "close", not "add a tiny edge".
    if (
        len(cleaned) >= 4
        and abs(cleaned[-1][0] - cleaned[0][0]) <= 1e-7
        and abs(cleaned[-1][1] - cleaned[0][1]) <= 1e-7
    ):
        cleaned.pop()
    if len(cleaned) < 3:
        raise ValueError("Polygon must have at least 3 unique vertices")

    polygon = Polygon(cleaned)
    if polygon.is_empty:
        raise ValueError("Polygon must enclose a non-zero area")
    if not polygon.is_valid:
        raise ValueError(
            "Polygon boundary self-intersects or overlaps; undo the last point and redraw "
            f"({explain_validity(polygon)})"
        )
    if polygon.area <= 0:
        raise ValueError("Polygon must enclose a non-zero area")
    return [*cleaned, cleaned[0]]


async def _active_site_boundary(
    db: AsyncSession,
    project_id: uuid.UUID,
    *,
    exclude_zone_id: uuid.UUID | None = None,
    for_update: bool = False,
    include_additional: bool = True,
) -> SiteZone | None:
    """Select the main boundary, or the first additional parcel if it was removed."""
    active = SiteZone.is_active_boundary.is_(True)
    additional = SiteZone.properties["site_boundary_role"].as_string() == "additional"
    statement = (
        select(SiteZone)
        .where(
            SiteZone.project_id == project_id,
            SiteZone.zone_type == "site_boundary",
            or_(active, additional) if include_additional else active,
        )
        .order_by(SiteZone.is_active_boundary.desc(), SiteZone.sort_order, SiteZone.created_at, SiteZone.id)
        .limit(1)
    )
    if exclude_zone_id is not None:
        statement = statement.where(SiteZone.id != exclude_zone_id)
    if for_update:
        statement = statement.with_for_update()
    result = await db.execute(statement)
    return result.scalar_one_or_none()


def _is_project_site_boundary(zone: SiteZone) -> bool:
    return zone.zone_type == "site_boundary" and (
        getattr(zone, "is_active_boundary", False) or (zone.properties or {}).get("site_boundary_role") == "additional"
    )


async def _site_boundary_scope(
    db: AsyncSession,
    project_id: uuid.UUID,
    first: SiteZone | None,
) -> list[SiteZone]:
    if first is None:
        return []
    result = await db.execute(
        select(SiteZone)
        .where(
            SiteZone.project_id == project_id,
            SiteZone.zone_type == "site_boundary",
            SiteZone.id != first.id,
            SiteZone.properties["site_boundary_role"].as_string() == "additional",
        )
        .order_by(SiteZone.sort_order, SiteZone.created_at, SiteZone.id)
        .with_for_update()
    )
    return [first, *result.scalars().all()]


def _boundary_covers_polygon(boundary_geometry, candidate: Polygon) -> bool:
    """Allow sub-decimetre projection drift while enforcing site containment."""
    try:
        boundary = boundary_geometry if isinstance(boundary_geometry, Polygon) else to_shape(boundary_geometry)
    except Exception:
        return False
    return bool(boundary.buffer(1e-9).covers(candidate))


def _boundary_for_candidate(
    boundaries: list[SiteZone],
    candidate: Polygon,
    *,
    zone_type: str = "",
    properties: dict | None = None,
) -> SiteZone | None:
    for boundary in boundaries:
        geometry = boundary.geometry
        if _boundary_covers_polygon(geometry, candidate):
            return boundary
        outline = geometry if isinstance(geometry, Polygon) else to_shape(geometry)
        if public_road_connection_fits(zone_type, properties, candidate, outline):
            return boundary
    return None


def _assert_disjoint_site_boundary(candidate: Polygon, existing: list[SiteZone]) -> None:
    for zone in existing:
        outline = zone.geometry if isinstance(zone.geometry, Polygon) else to_shape(zone.geometry)
        if candidate.relate_pattern(outline, "2********"):
            raise HTTPException(
                status_code=409,
                detail="Site boundaries can share an edge. Draw this outline outside the other parcels.",
            )


def _assert_optional_boundary_covers(
    active_boundary: SiteZone | None,
    candidate: Polygon,
    *,
    detail: str,
    zone_type: str = "",
    properties: dict | None = None,
) -> None:
    """Enforce parcel containment only when the project owns a boundary."""
    if (
        active_boundary is not None
        and _boundary_for_candidate(
            [active_boundary],
            candidate,
            zone_type=zone_type,
            properties=properties,
        )
        is None
    ):
        raise HTTPException(status_code=409, detail=detail)


async def _placement_boundary(
    db: AsyncSession,
    project_id: uuid.UUID,
    candidate: Polygon,
    zone_type: str,
    properties: dict | None,
) -> SiteZone | None:
    first = await _active_site_boundary(db, project_id, for_update=True)
    if first is None or _boundary_for_candidate([first], candidate, zone_type=zone_type, properties=properties):
        return first
    scope = await _site_boundary_scope(db, project_id, first)
    return _boundary_for_candidate(scope[1:], candidate, zone_type=zone_type, properties=properties) or first


_FLEXIBLE_PARK_VARIANTS = {
    "pocket-v1": ("urban_pocket_park", "urban_pocket_park_v0"),
    "greenway-v1": ("linear_park_greenway", "linear_park_greenway_v0"),
    "shade-courtyard-v1": ("urban_pocket_park", "urban_pocket_park_v1"),
    "meadow-grove-v1": ("urban_pocket_park", "urban_pocket_park_v2"),
}


def _validate_park_ground(properties: dict, active_boundary: SiteZone | None) -> None:
    """A standalone park prepares its own footprint at the picked ground datum.

    An existing site's ground remains authoritative. Never substitute a default
    elevation or reinterpret explicitly retained/natural ground as a level pad.
    """
    if active_boundary is not None:
        boundary_props = active_boundary.properties or {}
        if (
            boundary_props.get("terrain_strategy") == "landscape"
            or boundary_props.get("community_3d_mask_existing_tiles") is not True
        ):
            raise ValueError("Keep this park on a prepared level site.")
        return
    height = properties.get("terrain_elevation_m")
    if (
        properties.get("community_3d_mask_existing_tiles") is False
        or properties.get("terrain_strategy") == "landscape"
        or properties.get("park_terrain") is not None
    ):
        raise ValueError("This park needs a level footprint. Use prepared ground for this park.")
    if isinstance(height, bool) or not isinstance(height, (int, float)) or not math.isfinite(height):
        raise ValueError("The park ground is not loaded yet. Wait for the map, then place the park again.")


def _validate_flexible_park(
    polygon: Polygon,
    properties: dict,
    active_boundary: SiteZone | None,
) -> None:
    """Keep shape-first catalogue parks inside their executable metric contract."""
    programme = properties.get("pick_place_flexible_park")
    expected = _FLEXIBLE_PARK_VARIANTS.get(programme)
    if expected is None or expected != (
        properties.get("green_space_archetype_id"),
        properties.get("green_space_selected_variant_id"),
    ):
        raise ValueError("Choose one of the available flexible park designs again.")
    _validate_park_ground(properties, active_boundary)
    try:
        plan_public_realm_zone_recipe("green_space", polygon, properties, strict=True)
    except PublicRealmPlanningError as exc:
        raise ValueError(
            "This outline is outside the supported size or shape for this park. "
            "Adjust its corners or choose the other flexible park."
        ) from exc


async def _assert_boundary_covers_existing_zones(
    db: AsyncSession,
    project_id: uuid.UUID,
    candidate_boundary: Polygon,
    *,
    exclude_zone_id: uuid.UUID | None = None,
    other_boundaries: tuple[Polygon, ...] = (),
) -> None:
    statement = (
        select(SiteZone)
        .where(
            SiteZone.project_id == project_id,
            SiteZone.zone_type != "site_boundary",
        )
        .order_by(SiteZone.sort_order, SiteZone.created_at, SiteZone.id)
    )
    if exclude_zone_id is not None:
        statement = statement.where(SiteZone.id != exclude_zone_id)
    result = await db.execute(statement)
    outside: list[str] = []
    outlines = (candidate_boundary, *other_boundaries)
    buffered = [(outline.buffer(1e-9), outline) for outline in outlines]
    type_counts: dict[str, int] = {}
    for existing in result.scalars().all():
        kind = _boundary_zone_kind(existing.zone_type)
        type_counts[kind] = type_counts.get(kind, 0) + 1
        try:
            shape = to_shape(existing.geometry)
            covered = any(
                bounds.covers(shape)
                or public_road_connection_fits(existing.zone_type, existing.properties, shape, outline)
                for bounds, outline in buffered
            )
        except Exception:
            covered = False
        if not covered:
            outside.append(_boundary_zone_label(existing, type_counts[kind]))
    if outside:
        preview = ", ".join(outside[:3])
        suffix = "" if len(outside) <= 3 else f" and {len(outside) - 3} more"
        raise HTTPException(
            status_code=409,
            detail=(
                "The site boundary must contain every authored zone. "
                f"Outside the proposed boundary: {preview}{suffix}."
            ),
        )


def _boundary_zone_kind(zone_type: str) -> str:
    return {
        "road": "Street",
        "green_space": "Park",
        "building": "Building",
        "residential": "Building",
    }.get(zone_type, zone_type.replace("_", " ").title())


def _boundary_zone_label(zone: SiteZone, ordinal: int) -> str:
    """Name unnamed authored objects in the same terms students see in the editor."""
    if zone.name and zone.name.strip():
        return zone.name.strip()
    kind = _boundary_zone_kind(zone.zone_type)
    properties = zone.properties or {}
    variant = next(
        (
            str(properties[key]).strip()
            for key in (
                "road_selected_variant_id",
                "green_space_selected_variant_id",
                "development_selected_variant_id",
            )
            if properties.get(key)
        ),
        "",
    )
    variant = re.sub(r"_v\d+$", "", variant).replace("_", " ").replace("-", " ").strip().title()
    width = properties.get("width") if zone.zone_type == "road" else None
    details = [variant] if variant else []
    if isinstance(width, (int, float)) and not isinstance(width, bool) and math.isfinite(width) and width > 0:
        details.append(f"{width:g} m")
    detail = f" ({', '.join(details)})" if details else ""
    return f"{kind} #{ordinal}{detail}"


async def _invalidate_boundary_dependents(
    db: AsyncSession,
    boundary: SiteZone,
    *,
    previous_geometry=None,
    current_geometry=None,
) -> None:
    """Invalidate a derived plan, or restore it after an exact boundary undo.

    The previous one-way invalidation left an otherwise valid generated plan
    permanently stale after the user undid an accidental boundary drag.  A
    canonical source fingerprint now distinguishes that exact undo from a
    genuinely changed (including expanded) site.  Statuses are restored from
    the boundary's captured pre-edit state rather than guessed.
    """
    changed_at = datetime.now(timezone.utc).isoformat()
    zones_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == boundary.project_id,
            SiteZone.id != boundary.id,
        )
    )
    dependents = list(zones_result.scalars().all())

    snapshots_result = await db.execute(select(UrbanDnaSnapshot).where(UrbanDnaSnapshot.zone_id == boundary.id))
    snapshots = list(snapshots_result.scalars().all())
    snapshot_ids = [snapshot.id for snapshot in snapshots]
    scenarios: list[UrbanDnaScenario] = []
    if snapshot_ids:
        scenarios_result = await db.execute(
            select(UrbanDnaScenario).where(UrbanDnaScenario.snapshot_id.in_(snapshot_ids))
        )
        scenarios = list(scenarios_result.scalars().all())

    previous_fingerprint = plan_boundary_fingerprint(previous_geometry)
    current_fingerprint = plan_boundary_fingerprint(current_geometry)
    boundary_props = dict(getattr(boundary, "properties", None) or {})
    restore_state = boundary_props.get(PLAN_BOUNDARY_RESTORE_STATE_KEY)
    if not isinstance(restore_state, dict):
        restore_state = None
    source_fingerprint = restore_state.get("source_fingerprint") if restore_state is not None else None

    # A reordered/reversed ring has the same canonical identity.  It must not
    # refresh timestamps or destroy an active restore checkpoint.
    if (
        previous_fingerprint is not None
        and previous_fingerprint == current_fingerprint
        and current_fingerprint != source_fingerprint
    ):
        return

    if current_fingerprint is not None and current_fingerprint == source_fingerprint:
        snapshot_state = {
            item.get("id"): item
            for item in (restore_state.get("snapshots") or [])
            if isinstance(item, dict) and isinstance(item.get("id"), str)
        }
        scenario_state = {
            item.get("id"): item
            for item in (restore_state.get("scenarios") or [])
            if isinstance(item, dict) and isinstance(item.get("id"), str)
        }
        matching_snapshot_ids: set[str] = set()
        for snapshot in snapshots:
            dna = snapshot.dna if isinstance(snapshot.dna, dict) else {}
            snapshot_fingerprint = plan_boundary_fingerprint(dna.get("site_boundary"))
            saved = snapshot_state.get(str(snapshot.id))
            if snapshot_fingerprint == current_fingerprint and saved is not None:
                snapshot.status = saved.get("status", snapshot.status)
                snapshot.error = saved.get("error")
                matching_snapshot_ids.add(str(snapshot.id))
            elif snapshot_fingerprint is not None:
                snapshot.status = "failed"
                snapshot.error = _PLAN_BOUNDARY_STALE_MESSAGE

        for scenario in scenarios:
            saved = scenario_state.get(str(scenario.id))
            if str(scenario.snapshot_id) in matching_snapshot_ids and saved is not None:
                scenario.status = saved.get("status", scenario.status)
                scenario.error = saved.get("error")
            else:
                scenario.status = "failed"
                scenario.error = _PLAN_BOUNDARY_STALE_MESSAGE

        for dependent in dependents:
            props = dict(dependent.properties or {})
            if not isinstance(props.get("_plan_scenario"), str):
                continue
            if props.get("_plan_boundary_fingerprint") == current_fingerprint:
                props.pop("_plan_boundary_stale", None)
                props.pop("_plan_boundary_changed_at", None)
            else:
                props.update(
                    {
                        "_plan_boundary_stale": True,
                        "_plan_boundary_zone_id": str(boundary.id),
                        "_plan_boundary_changed_at": changed_at,
                    }
                )
            dependent.properties = props
            flag_modified(dependent, "properties")

        boundary_props.pop(PLAN_BOUNDARY_RESTORE_STATE_KEY, None)
        boundary.properties = boundary_props
        flag_modified(boundary, "properties")
        return

    # Capture one checkpoint for the full edit/undo sequence.  Subsequent
    # drags retain the original source identity and exact prior statuses.
    if restore_state is None:
        restore_state = {
            "schema_version": _PLAN_BOUNDARY_RESTORE_SCHEMA_VERSION,
            "source_fingerprint": previous_fingerprint,
            "source_zone_id": str(boundary.id),
            "captured_at": changed_at,
            "snapshots": [
                {
                    "id": str(snapshot.id),
                    "status": snapshot.status,
                    "error": snapshot.error,
                }
                for snapshot in snapshots
            ],
            "scenarios": [
                {
                    "id": str(scenario.id),
                    "status": scenario.status,
                    "error": scenario.error,
                }
                for scenario in scenarios
            ],
        }
        boundary_props[PLAN_BOUNDARY_RESTORE_STATE_KEY] = restore_state
        boundary.properties = boundary_props
        flag_modified(boundary, "properties")

    snapshot_fingerprints = {
        str(snapshot.id): plan_boundary_fingerprint(
            snapshot.dna.get("site_boundary") if isinstance(snapshot.dna, dict) else None
        )
        for snapshot in snapshots
    }
    matching_snapshot_ids = [
        snapshot_id for snapshot_id, fingerprint in snapshot_fingerprints.items() if fingerprint == previous_fingerprint
    ]
    legacy_snapshot_id = matching_snapshot_ids[0] if len(matching_snapshot_ids) == 1 else None
    for dependent in dependents:
        props = dict(dependent.properties or {})
        if not isinstance(props.get("_plan_scenario"), str):
            continue
        if previous_fingerprint is not None:
            props.setdefault("_plan_boundary_fingerprint", previous_fingerprint)
        if legacy_snapshot_id is not None:
            props.setdefault("_plan_snapshot_id", legacy_snapshot_id)
        props.update(
            {
                "_plan_boundary_stale": True,
                "_plan_boundary_zone_id": str(boundary.id),
                "_plan_boundary_changed_at": changed_at,
            }
        )
        dependent.properties = props
        flag_modified(dependent, "properties")

    for snapshot in snapshots:
        snapshot.status = "failed"
        snapshot.error = _PLAN_BOUNDARY_STALE_MESSAGE
    for scenario in scenarios:
        scenario.status = "failed"
        scenario.error = _PLAN_BOUNDARY_STALE_MESSAGE


async def _invalidate_residual_landscape(
    db: AsyncSession,
    project_id: uuid.UUID,
    *,
    changed_zone_id: uuid.UUID,
    reason: str,
    boundary: SiteZone | None = None,
) -> None:
    """Fail closed when authored geometry changes after a 3D compile.

    Residual landscaping is derived from the complete set of physical zones,
    not an independently editable polygon. Keeping an old recipe visible after
    any contributing zone changes would make the scene look plausible while no
    longer matching the plan. Preserve the recipe for diagnostics, but mark it
    stale so clients ignore it until Community 3D is rebuilt.
    """

    await lock_residual_landscape_project(db, project_id)

    if boundary is not None:
        boundaries = [boundary] if boundary.zone_type == "site_boundary" else []
    else:
        boundaries_result = await db.execute(
            select(SiteZone)
            .where(
                SiteZone.project_id == project_id,
                SiteZone.zone_type == "site_boundary",
            )
            .execution_options(populate_existing=True)
        )
        boundaries = list(boundaries_result.scalars().all())

    for site_boundary in boundaries:
        if mark_residual_landscape_stale(
            site_boundary,
            changed_zone_id=str(changed_zone_id),
            reason=reason,
        ):
            flag_modified(site_boundary, "properties")


def _residual_source_identity(
    zone_type: str | None,
    properties: dict | None,
) -> tuple[str, str | None, bool]:
    """Return only fields that can change residual occupancy/classification.

    Material, render and generated-texture metadata are deliberately excluded:
    they do not move a polygon or change whether it is a building, park,
    street, framework overlay or unclassified physical zone.
    """

    props = properties or {}
    return (
        str(zone_type or ""),
        str(props.get("_plan_role")) if props.get("_plan_role") is not None else None,
        bool(props.get("development_archetype_id")),
    )


def _safe_int(value, default: int) -> int:
    """Best-effort integer parsing with fallback."""
    try:
        if value is None:
            return default
        if isinstance(value, bool):
            return int(value)
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return default
            return int(float(stripped))
        return int(value)
    except (TypeError, ValueError):
        return default


def _normalize_building_ids(raw_ids) -> list[uuid.UUID]:
    """Normalize zone building_ids payloads into valid UUID objects."""
    if raw_ids is None:
        return []

    candidates = raw_ids if isinstance(raw_ids, list) else [raw_ids]
    normalized: list[uuid.UUID] = []
    for item in candidates:
        try:
            normalized.append(item if isinstance(item, uuid.UUID) else uuid.UUID(str(item)))
        except (TypeError, ValueError, AttributeError):
            logger.warning("Skipping invalid building id in zone payload: %r", item)
    return normalized


def _safe_optional_int(value) -> int | None:
    """Best-effort optional integer parsing."""
    if value is None:
        return None
    try:
        if isinstance(value, bool):
            return int(value)
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return None
            return int(float(stripped))
        return int(value)
    except (TypeError, ValueError):
        return None


def _safe_optional_float(value) -> float | None:
    """Best-effort optional float parsing."""
    if value is None:
        return None
    try:
        if isinstance(value, bool):
            return float(int(value))
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return None
            return float(stripped)
        return float(value)
    except (TypeError, ValueError):
        return None


def _compact_spec_values(values: dict) -> dict:
    """Drop None/empty-string values while preserving False/0/list/dict payloads."""
    return {
        key: value
        for key, value in values.items()
        if value is not None and (not isinstance(value, str) or value.strip() != "")
    }


STYLE_METADATA_KEYS = (
    "development_subcategory",
    "development_aesthetic_category",
    "development_selected_reference",
    "development_archetype_id",
    "development_selected_variant_id",
    "development_archetype_label",
    "development_archetype_image",
    "development_archetype_images",
    "development_style_profile",
    "generation_style_input",
)


def _extract_building_style_metadata(props: dict) -> dict:
    """Extract structured building style metadata from zone properties."""
    return _compact_spec_values({key: props.get(key) for key in STYLE_METADATA_KEYS})


def _base_building_specifications(props: dict, description_text: Optional[str] = None) -> dict:
    """Create a consistent baseline specifications payload for building records."""
    specs = {
        "development_type": props.get("development_type"),
        "development_aesthetic": props.get("development_aesthetic"),
        "development_aesthetic_category": props.get("development_aesthetic_category"),
        "description_text": description_text if description_text is not None else props.get("description_text"),
        "facade_material": props.get("facade_material"),
        "roof_style": props.get("roof_style"),
    }
    specs.update(_extract_building_style_metadata(props))
    return _compact_spec_values(specs)


def _build_neighbor_list(zones: list) -> list[dict]:
    """Build a neighbor list with geometry for AI layout context.

    Extracts coordinates, dimensions, and properties for each zone
    so the AI can understand spatial relationships.
    """
    neighbors = []
    for z in zones:
        zp = z.properties or {}
        coords = []
        center = None
        width_m = 0
        depth_m = 0
        try:
            shape = to_shape(z.geometry)
            coords = [[c[0], c[1]] for c in shape.exterior.coords[:-1]]
            centroid = shape.centroid
            center = [centroid.x, centroid.y]
            bounds = shape.bounds
            center_lat = centroid.y
            m_lon = 111320 * abs(math.cos(math.radians(center_lat)))
            width_m = abs(bounds[2] - bounds[0]) * m_lon
            depth_m = abs(bounds[3] - bounds[1]) * 111320
        except Exception:
            pass

        neighbors.append(
            {
                "zone_type": z.zone_type,
                "name": z.name,
                "properties": zp,
                "coordinates": coords,
                "center": center,
                "width_m": round(width_m, 1),
                "depth_m": round(depth_m, 1),
            }
        )
    return neighbors


MAX_PREVIEW_HISTORY = 20


async def _append_preview_history(
    zone: "SiteZone",
    db: AsyncSession,
    *,
    image_url: str,
    label: str,
    strategy: str,
    preview_type: str,
    option_index: int = 0,
    layout_data: Optional[dict] = None,
) -> None:
    """Append a preview entry to zone.properties._preview_history (capped at 20)."""
    props = zone.properties or {}
    history: list = props.get("_preview_history", [])
    entry = {
        "image_url": image_url,
        "label": label,
        "strategy": strategy,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "preview_type": preview_type,
        "option_index": option_index,
    }
    if layout_data is not None:
        entry["layout_data"] = layout_data
    history.append(entry)
    if len(history) > MAX_PREVIEW_HISTORY:
        history = history[-MAX_PREVIEW_HISTORY:]
    props["_preview_history"] = history
    zone.properties = props
    flag_modified(zone, "properties")
    db.add(zone)
    await db.flush()


def _zone_to_response(zone: SiteZone, *, include_site_area: bool = True) -> dict:
    """Convert a SiteZone ORM object to a response dict with coordinates."""
    coords: list[list[float]] = []
    site_area_m2 = None
    if zone.geometry is not None:
        try:
            polygon = to_shape(zone.geometry)
            coords = [[c[0], c[1]] for c in polygon.exterior.coords[:-1]]  # Exclude closing point
            if include_site_area and zone.zone_type == "site_boundary" and coords and polygon.is_valid:
                measured = project_geometry(polygon, local_metric_transformer(polygon)).area
                if math.isfinite(measured) and measured > 0:
                    site_area_m2 = round(measured, 2)
        except Exception:
            pass

    response = {
        "id": zone.id,
        "project_id": zone.project_id,
        "name": zone.name,
        "zone_type": zone.zone_type,
        "coordinates": coords,
        "color": zone.color,
        "properties": zone.properties,
        "is_active_boundary": bool(getattr(zone, "is_active_boundary", zone.zone_type == "site_boundary")),
        "sort_order": zone.sort_order,
        "building_id": zone.building_id,
        "building_ids": _normalize_building_ids(zone.building_ids) or None,
        "created_at": zone.created_at,
        "updated_at": zone.updated_at,
    }
    if site_area_m2 is not None:
        response["site_area_m2"] = site_area_m2
    return response


def _snapshot_from_zone(zone: SiteZone) -> dict:
    """Build a JSON-safe snapshot dict from a SiteZone ORM object."""
    snapshot = _zone_to_response(zone, include_site_area=False)
    for key in ("id", "project_id", "building_id"):
        if snapshot.get(key) is not None:
            snapshot[key] = str(snapshot[key])
    if snapshot.get("building_ids"):
        snapshot["building_ids"] = [str(b) for b in snapshot["building_ids"]]
    for key in ("created_at", "updated_at"):
        if snapshot.get(key) is not None:
            snapshot[key] = snapshot[key].isoformat() if hasattr(snapshot[key], "isoformat") else str(snapshot[key])
    return snapshot


def _optional_uuid(value) -> uuid.UUID | None:
    if value is None:
        return None
    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))


def _wkt_from_snapshot(snapshot: dict) -> str:
    coords = [list(coord) for coord in snapshot.get("coordinates", [])]
    if len(coords) < 3:
        raise HTTPException(status_code=400, detail="Snapshot has insufficient coordinates to restore")
    if coords[0] != coords[-1]:
        coords.append(coords[0])
    return ", ".join(f"{c[0]} {c[1]}" for c in coords)


async def _restore_zone_snapshot(
    db: AsyncSession,
    snapshot: dict,
    *,
    project_id: uuid.UUID,
    expected_zone_id: uuid.UUID | None = None,
) -> SiteZone:
    """Apply a zone snapshot without recording history."""
    await lock_residual_landscape_project(db, project_id)
    try:
        zone_id = uuid.UUID(str(snapshot["id"]))
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Snapshot is missing a valid zone id")

    if expected_zone_id is not None and zone_id != expected_zone_id:
        raise HTTPException(status_code=400, detail="Snapshot zone id does not match request zone id")

    snapshot_project_id = _optional_uuid(snapshot.get("project_id")) or project_id
    if snapshot_project_id != project_id:
        raise HTTPException(status_code=400, detail="Snapshot project id does not match request project id")

    coords_str = _wkt_from_snapshot(snapshot)
    # Undo can remove a zone's compiled building after the client captured its
    # snapshot. Rebinding that now-deleted ID violates the FK and makes Redo
    # fail with a 500. Keep only live links; the authored zone can be compiled
    # again when its building representation is needed.
    primary_building_id = _optional_uuid(snapshot.get("building_id"))
    snapshot_building_ids = _normalize_building_ids(snapshot.get("building_ids"))
    candidate_building_ids = set(snapshot_building_ids)
    if primary_building_id:
        candidate_building_ids.add(primary_building_id)
    if candidate_building_ids:
        live_result = await db.execute(
            select(Building.id).where(
                Building.project_id == project_id,
                Building.id.in_(candidate_building_ids),
            )
        )
        live_building_ids = set(live_result.scalars().all())
    else:
        live_building_ids = set()
    building_ids = [str(bid) for bid in snapshot_building_ids if bid in live_building_ids] or None
    if primary_building_id not in live_building_ids:
        primary_building_id = uuid.UUID(building_ids[0]) if building_ids else None

    zone_result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = zone_result.scalar_one_or_none()

    if zone and zone.project_id != project_id:
        raise HTTPException(status_code=403, detail="Not authorized to restore this zone")

    snapshot_is_boundary = snapshot.get("zone_type") == "site_boundary"
    snapshot_is_active = bool(snapshot.get("is_active_boundary", snapshot_is_boundary)) and snapshot_is_boundary
    snapshot_is_additional = (
        snapshot_is_boundary and (snapshot.get("properties") or {}).get("site_boundary_role") == "additional"
    )
    if snapshot_is_active:
        existing_boundary = await _active_site_boundary(
            db,
            project_id,
            exclude_zone_id=zone_id,
            for_update=True,
            include_additional=False,
        )
        if existing_boundary is not None:
            raise HTTPException(
                status_code=409,
                detail="Cannot restore a second main site boundary.",
            )

    if snapshot_is_active or snapshot_is_additional:
        first = await _active_site_boundary(db, project_id, for_update=True)
        scope = [other for other in await _site_boundary_scope(db, project_id, first) if other.id != zone_id]
        if snapshot_is_additional and not scope:
            raise HTTPException(
                status_code=409, detail="Restore the first site boundary before restoring another parcel."
            )
        _assert_disjoint_site_boundary(wkt.loads(f"POLYGON(({coords_str}))"), scope)

    if zone:
        zone.name = snapshot.get("name")
        zone.zone_type = snapshot["zone_type"]
        zone.geometry = WKTElement(f"POLYGON(({coords_str}))", srid=4326)
        zone.color = snapshot.get("color", "#9b59b6")
        zone.properties = snapshot.get("properties")
        zone.is_active_boundary = snapshot_is_active
        zone.sort_order = snapshot.get("sort_order", 0)
        zone.building_id = primary_building_id
        zone.building_ids = building_ids
    else:
        zone = SiteZone(
            id=zone_id,
            project_id=project_id,
            name=snapshot.get("name"),
            zone_type=snapshot["zone_type"],
            geometry=WKTElement(f"POLYGON(({coords_str}))", srid=4326),
            color=snapshot.get("color", "#9b59b6"),
            properties=snapshot.get("properties"),
            is_active_boundary=snapshot_is_active,
            sort_order=snapshot.get("sort_order", 0),
            building_id=primary_building_id,
            building_ids=building_ids,
        )
        db.add(zone)

    if mark_community_3d_stale(
        zone,
        reason="Zone history restored; rebuild Community 3D before Direct rendering.",
    ):
        flag_modified(zone, "properties")

    await _invalidate_residual_landscape(
        db,
        project_id,
        changed_zone_id=zone_id,
        reason="Zone history restored; rebuild Community 3D landscaping.",
        boundary=zone if zone.zone_type == "site_boundary" else None,
    )
    await db.flush()
    await db.refresh(zone)
    return zone


async def _record_zone_history(
    db: AsyncSession,
    zone: SiteZone,
    action: str,
    user: User,
    description: str | None = None,
    previous_snapshot: dict | None = None,
) -> None:
    """Record a zone snapshot in the history table."""
    entry = ZoneHistory(
        zone_id=zone.id,
        project_id=zone.project_id,
        action=action,
        snapshot=_snapshot_from_zone(zone),
        previous_snapshot=previous_snapshot,
        user_id=user.id,
        user_email=user.email,
        description=description,
    )
    db.add(entry)


async def _ensure_project_access(
    db: AsyncSession,
    project_id: uuid.UUID,
    user: User,
    *,
    write: bool = False,
) -> Project:
    """Verify that the user can read or edit project-scoped zone history."""
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if project.owner_id == user.id or is_admin_or_above(user):
        return project

    permission_filter = (
        ProjectShare.permission == "editor" if write else ProjectShare.permission.in_(("viewer", "editor"))
    )
    share_result = await db.execute(
        select(ProjectShare).where(
            ProjectShare.project_id == project_id,
            ProjectShare.user_id == user.id,
            permission_filter,
        )
    )
    if not share_result.scalar_one_or_none():
        action = "edit" if write else "view"
        raise HTTPException(status_code=403, detail=f"Not authorized to {action} zones in this project")

    return project


async def _validate_elevated_rail_neighbours(
    db, project_id, coordinates, properties, exclude_id=None, zone_type="road"
):
    """Keep the old rail gate and source-locked bridge reservations under the project lock."""
    from app.services.native_bridge_clearance import validate_modular_bridge_overlap

    # Native paths and bridges persist as road; street/path are runtime aliases,
    # not members of PostgreSQL's zone_type enum.
    result = await db.execute(select(SiteZone).where(SiteZone.project_id == project_id, SiteZone.zone_type == "road"))
    zones = [zone for zone in result.scalars().all() if zone.id != exclude_id]
    neighbours = [(list(to_shape(z.geometry).exterior.coords), z.properties or {}) for z in zones]
    if zone_type == "road":
        validate_rail_overlap(
            coordinates,
            properties or {},
            [source for source, zone in zip(neighbours, zones) if zone.zone_type == "road"],
        )
    validate_modular_bridge_overlap(coordinates, properties or {}, neighbours)


async def _assert_new_catalogue_building_clear(db, project_id, zone_type, polygon, properties, *, editing_id=None):
    """Backstop stale clients and recovered drafts under the project write lock.

    Request-ID reconciliation must happen first: a successful save whose reply
    was lost is not a new placement. Imported alternatives retain their existing
    compile-scope validation; this guard protects ordinary catalogue placement.
    """
    properties = properties or {}
    if (
        zone_type not in ("building", "residential")
        or not properties.get("pick_place_asset")
        or properties.get("_imported_from")
        or properties.get("_plan_snapshot_id")
        or properties.get("_plan_role") == "framework_height"
    ):
        return
    result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == project_id,
            SiteZone.zone_type.in_(("building", "residential")),
        )
    )
    candidate = SimpleNamespace(id="new-placement", zone_type=zone_type, geometry=polygon, properties=properties)
    for neighbour in result.scalars().all():
        if editing_id is not None and neighbour.id == editing_id:
            continue
        props = neighbour.properties or {}
        if (
            props.get("_imported_from")
            or props.get("_plan_snapshot_id")
            or props.get("_plan_role") == "framework_height"
        ):
            continue
        if community_3d_building_overlaps([candidate, neighbour]):
            label = neighbour.name or props.get("development_archetype_label") or "another saved building"
            raise HTTPException(
                status_code=422,
                detail=(
                    f"This placement overlaps {label}. Reload the saved plan and place it in a clear area. "
                    "Your existing buildings have not been changed."
                ),
            )


@router.get("/projects/{project_id}/road-network")
async def get_road_network(
    project_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Resolve a source-keyed graph without mutating editable zone/history IDs."""
    from app.services.road_network import network_snapshot
    from starlette.concurrency import run_in_threadpool

    await _ensure_project_access(db, project_id, user)
    result = await db.execute(
        select(SiteZone)
        .where(
            SiteZone.project_id == project_id,
            SiteZone.zone_type == "road",
        )
        .order_by(SiteZone.id)
    )
    sources = [{"id": str(z.id), "properties": z.properties or {}} for z in result.scalars().all()]
    try:
        return await run_in_threadpool(network_snapshot, json.dumps(sources, sort_keys=True))
    except (ValueError, TypeError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid procedural road: {exc}") from exc


@router.get("/projects/{project_id}/zones", response_model=list[SiteZoneResponse])
async def list_zones(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_current_user),
    share_token: str | None = None,
):
    """List all site zones in a project, ordered by sort_order."""
    await check_project_read_access(project_id, user, db, share_token)
    result = await db.execute(
        select(SiteZone)
        .where(SiteZone.project_id == project_id)
        .order_by(SiteZone.is_active_boundary.desc(), SiteZone.sort_order, SiteZone.created_at)
    )
    zones = result.scalars().all()
    return [_zone_to_response(z) for z in zones]


_CREATE_REQUEST_FIELDS = {"_client_request_id", "_client_request_hash"}


def _create_request_hash(zone_in: SiteZoneCreate) -> str:
    payload = zone_in.model_dump(mode="json", exclude={"client_request_id"})
    payload["properties"] = {
        key: value for key, value in (payload.get("properties") or {}).items() if key not in _CREATE_REQUEST_FIELDS
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    ).hexdigest()


def _check_expected_zone_version(zone: SiteZone, expected: datetime | None) -> None:
    if expected is None:
        return
    if expected.tzinfo is None:
        raise HTTPException(status_code=422, detail="expected_updated_at must include a timezone")
    if zone.updated_at != expected:
        raise HTTPException(
            status_code=409,
            detail="This zone changed after you loaded it. Refresh before applying your edit.",
        )


@router.post(
    "/projects/{project_id}/zones",
    response_model=SiteZoneResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_zone(
    project_id: uuid.UUID,
    zone_in: SiteZoneCreate,
    request: Request,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Create a site zone in a project."""
    # Verify project exists
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Check editor permission (admins bypass)
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized to add zones to this project")

    await lock_residual_landscape_project(db, project_id)

    request_id = getattr(zone_in, "client_request_id", None)
    request_hash = _create_request_hash(zone_in) if request_id else None
    if request_id:
        previous = await db.execute(
            select(SiteZone).where(
                SiteZone.project_id == project_id,
                SiteZone.properties["_client_request_id"].astext == str(request_id),
            )
        )
        existing = previous.scalar_one_or_none()
        if existing:
            if (existing.properties or {}).get("_client_request_hash") != request_hash:
                raise HTTPException(
                    status_code=409,
                    detail="This save request ID was used for a different zone",
                )
            return _zone_to_response(existing)

    # Convert coordinates to a valid WKT POLYGON. Invalid rings used to be
    # accepted by PostGIS and fail much later in the master planner.
    try:
        road_input = prepare_road_update(zone_in.model_dump()) if zone_in.zone_type == "road" else zone_in.model_dump()
        coords = _validated_polygon_coordinates(road_input["coordinates"])
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    candidate_polygon = Polygon(coords)
    additional = (
        zone_in.zone_type == "site_boundary" and (zone_in.properties or {}).get("site_boundary_role") == "additional"
    )
    if zone_in.zone_type == "site_boundary":
        active_boundary = await _active_site_boundary(db, project_id, for_update=True)
        if additional:
            if active_boundary is None:
                raise HTTPException(status_code=409, detail="Save the first site boundary before adding another.")
            _assert_disjoint_site_boundary(
                candidate_polygon, await _site_boundary_scope(db, project_id, active_boundary)
            )
        elif active_boundary is not None:
            raise HTTPException(status_code=409, detail="Use Add additional site boundary to draw another parcel.")
        else:
            await _assert_boundary_covers_existing_zones(db, project_id, candidate_polygon)
    else:
        active_boundary = await _placement_boundary(
            db, project_id, candidate_polygon, zone_in.zone_type, zone_in.properties
        )
        _assert_optional_boundary_covers(
            active_boundary,
            candidate_polygon,
            detail="The new zone must stay completely inside a site boundary.",
            zone_type=zone_in.zone_type,
            properties=zone_in.properties,
        )

    await _assert_new_catalogue_building_clear(
        db,
        project_id,
        zone_in.zone_type,
        candidate_polygon,
        zone_in.properties,
    )
    try:
        validate_fit(zone_in.zone_type, zone_in.properties, zone_in.coordinates)
        validate_custom_street(zone_in.zone_type, zone_in.properties)
        validate_studio_zone(zone_in.zone_type, zone_in.properties, coords)
        validate_brt_properties(zone_in.properties)
        validate_tram_properties(zone_in.properties)
        validate_tram_ground(zone_in.properties, active_boundary.properties if active_boundary else None)
        validate_brt_ground(zone_in.properties, active_boundary.properties if active_boundary else None)
        validate_specialist_properties(zone_in.properties)
        validate_specialist_ground(zone_in.properties, active_boundary.properties if active_boundary else None)
        if zone_in.zone_type in ("road", "street", "path"):
            await _validate_elevated_rail_neighbours(
                db, project_id, coords, zone_in.properties, zone_type=zone_in.zone_type
            )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if (zone_in.properties or {}).get("green_space_native_layout") is not None:
        try:
            plan_native_park(candidate_polygon, zone_in.properties)
            _validate_park_ground(zone_in.properties, active_boundary)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    if (zone_in.properties or {}).get("pick_place_flexible_park") is not None:
        try:
            _validate_flexible_park(candidate_polygon, zone_in.properties, active_boundary)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    coords_str = ", ".join(f"{c[0]} {c[1]}" for c in coords)

    zone = SiteZone(
        project_id=project_id,
        name=zone_in.name or ("Additional site boundary" if additional else None),
        zone_type=zone_in.zone_type,
        geometry=WKTElement(f"POLYGON(({coords_str}))", srid=4326),
        color=zone_in.color,
        properties={
            **{
                key: value
                for key, value in (road_input.get("properties") or {}).items()
                if key not in _CREATE_REQUEST_FIELDS and key != "site_boundary_role"
            },
            **({"site_boundary_role": "additional"} if additional else {}),
            **(
                {
                    "_client_request_id": str(request_id),
                    "_client_request_hash": request_hash,
                }
                if request_id
                else {}
            ),
        },
        is_active_boundary=zone_in.zone_type == "site_boundary" and not additional,
        sort_order=zone_in.sort_order,
    )

    db.add(zone)
    await db.flush()
    await db.refresh(zone)

    if (zone.properties or {}).get("user_generated_source_id"):
        from app.services.user_generated_models import attach_generated_model
        from app.api.v1.lego_assembly import _stamp_community_3d

        generated = await attach_generated_model(db, zone, user, zone.properties["user_generated_source_id"])
        _stamp_community_3d(zone, "building", datetime.now(timezone.utc).isoformat(), "meshy", building=generated)

    # Keep boundary creation atomic and fast. Surrounding OSM context is useful
    # enrichment, but Overpass can take tens of seconds or be unavailable. The
    # client starts that independent request after this authoritative boundary
    # has been saved, so enrichment can never make the core action look failed.
    await _invalidate_residual_landscape(
        db,
        project_id,
        changed_zone_id=zone.id,
        reason=(
            "Site boundary created; resolve the authoritative boundary and rebuild Community 3D landscaping."
            if zone_in.zone_type == "site_boundary"
            else "Authored zone created; rebuild Community 3D landscaping."
        ),
    )

    if (zone.properties or {}).get("user_generated_source_id"):
        # Attaching the model updates the row after its initial refresh. Load
        # database-generated timestamps explicitly before synchronous history serialization.
        await db.flush()
        await db.refresh(zone)

    # Record history (skip during undo/redo)
    if not request.headers.get("x-skip-history"):
        await _record_zone_history(db, zone, "create", user, f"Created {zone_in.zone_type} zone")

    response = _zone_to_response(zone)
    # The next browser read must see this drawing. On newer FastAPI, yield
    # dependency cleanup runs after sending the response, too late to commit
    # a save or report a commit failure to the student.
    await db.commit()
    return response


# =============================================================================
# OSM Context Endpoints
# =============================================================================


@router.get("/{zone_id}/public-road-context")
async def public_road_context(
    zone_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")
    await _ensure_project_access(db, zone.project_id, user)
    if zone.zone_type != "site_boundary":
        raise HTTPException(status_code=400, detail="Choose a site boundary for nearby road suggestions.")
    try:
        return await fetch_public_road_context(
            to_shape(zone.geometry),
            clear_inside=(zone.properties or {}).get("community_3d_mask_existing_tiles") is True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503, detail="Nearby roads could not load. You can keep drawing or retry the lookup."
        ) from exc


@router.post("/{zone_id}/fetch-context", response_model=OSMContextResponse)
async def fetch_context(
    zone_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Fetch OSM features for a site_boundary zone and store in properties."""
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    if zone.zone_type != "site_boundary":
        raise HTTPException(status_code=400, detail="Only site_boundary zones support context fetching")

    await _ensure_project_access(db, zone.project_id, user, write=True)
    source_updated_at = zone.updated_at
    shape = to_shape(zone.geometry)
    fetcher = OSMContextFetcher()
    try:
        osm_context = await fetcher.fetch(shape)
    except httpx.HTTPError as exc:
        logger.warning("Optional OSM context unavailable for zone %s: %s", zone_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Nearby map context is temporarily unavailable; the site boundary is saved.",
        ) from exc

    # Fetching context must not overwrite an edit made while the network was slow.
    await lock_residual_landscape_project(db, zone.project_id)
    await db.refresh(zone)
    _check_expected_zone_version(zone, source_updated_at)
    # Store derived context and report precisely which local revision advanced.
    updated_props = dict(zone.properties or {})
    updated_props["_osm_context"] = osm_context
    zone.properties = updated_props
    zone.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(zone)

    # Convert to response schema
    from app.schemas.schemas import OSMContextBuilding, OSMContextRoad, OSMContextFeature

    return OSMContextResponse(
        zone_id=zone.id,
        source_updated_at=source_updated_at,
        updated_at=zone.updated_at,
        buildings=[
            OSMContextBuilding(
                osm_id=b["osm_id"],
                coordinates=b["coordinates"],
                height_m=b.get("height_m"),
                building_type=b.get("building_type", "yes"),
                name=b.get("name"),
                levels=b.get("levels"),
            )
            for b in osm_context.get("buildings", [])
        ],
        roads=[
            OSMContextRoad(
                osm_id=r["osm_id"],
                coordinates=r["coordinates"],
                width_m=r.get("width_m", 6.0),
                road_type=r.get("road_type", "residential"),
                name=r.get("name"),
                surface=r.get("surface"),
                lanes=r.get("lanes"),
            )
            for r in osm_context.get("roads", [])
        ],
        water=[
            OSMContextFeature(
                osm_id=w["osm_id"],
                coordinates=w["coordinates"],
                feature_type=w.get("water_type", "water"),
                name=w.get("name"),
            )
            for w in osm_context.get("water", [])
        ],
        parks=[
            OSMContextFeature(
                osm_id=p["osm_id"],
                coordinates=p["coordinates"],
                feature_type=p.get("park_type", "park"),
                name=p.get("name"),
            )
            for p in osm_context.get("parks", [])
        ],
        fetched_at=osm_context.get("fetched_at", ""),
        buffer_m=osm_context.get("buffer_m", 50),
    )


@router.put("/{zone_id}", response_model=SiteZoneResponse)
async def update_zone(
    zone_id: uuid.UUID,
    zone_in: SiteZoneUpdate,
    request: Request,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Update a site zone's properties or geometry."""
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    # Check editor permission on parent project (admins bypass)
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized to edit zones in this project")

    await lock_residual_landscape_project(db, zone.project_id)
    await db.refresh(zone)
    _check_expected_zone_version(zone, getattr(zone_in, "expected_updated_at", None))

    # Capture state BEFORE the update for diff / revert
    before_snapshot = _snapshot_from_zone(zone)

    update_data = zone_in.model_dump(exclude_unset=True, exclude={"expected_updated_at"})
    if "properties" in update_data:
        update_data["properties"] = {
            **{
                key: value
                for key, value in (update_data["properties"] or {}).items()
                if key not in _CREATE_REQUEST_FIELDS and key != "site_boundary_role"
            },
            **{
                key: value
                for key, value in (zone.properties or {}).items()
                if key in _CREATE_REQUEST_FIELDS or key == "site_boundary_role"
            },
        }
    if zone.zone_type == "road":
        try:
            update_data = prepare_road_update(update_data, zone.properties)
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    requested_zone_type = update_data.get("zone_type", zone.zone_type)
    if requested_zone_type != zone.zone_type and (
        requested_zone_type == "site_boundary" or zone.zone_type == "site_boundary"
    ):
        raise HTTPException(
            status_code=409,
            detail="A site's boundary role cannot be changed. Delete and redraw the boundary instead.",
        )
    zone_geometry_changed = False
    boundary_geometry_changed = False
    updated_coordinates: list[list[float]] | None = None

    # Handle coordinates to geometry conversion
    if "coordinates" in update_data:
        raw_coords = update_data.pop("coordinates")
        if raw_coords:
            try:
                coords = _validated_polygon_coordinates(raw_coords)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            zone_geometry_changed = _coordinates_materially_changed(before_snapshot.get("coordinates"), coords)
            updated_coordinates = coords
            boundary_geometry_changed = zone.zone_type == "site_boundary" and zone_geometry_changed
            candidate_polygon = Polygon(coords)
            # Boundary edits must preserve the same containment contract as
            # initial placement. Reject before mutating or invalidating 3D.
            if zone.zone_type == "site_boundary":
                other = []
                if _is_project_site_boundary(zone):
                    first = await _active_site_boundary(db, zone.project_id, for_update=True)
                    scope = await _site_boundary_scope(db, zone.project_id, first)
                    other = [boundary for boundary in scope if boundary.id != zone.id]
                    _assert_disjoint_site_boundary(candidate_polygon, other)
                await _assert_boundary_covers_existing_zones(
                    db,
                    zone.project_id,
                    candidate_polygon,
                    exclude_zone_id=zone.id,
                    other_boundaries=tuple(to_shape(boundary.geometry) for boundary in other),
                )
            else:
                active_boundary = await _placement_boundary(
                    db,
                    zone.project_id,
                    candidate_polygon,
                    requested_zone_type,
                    update_data.get("properties", zone.properties),
                )
                _assert_optional_boundary_covers(
                    active_boundary,
                    candidate_polygon,
                    detail="The updated zone must stay completely inside the active site boundary.",
                    zone_type=requested_zone_type,
                    properties=update_data.get("properties", zone.properties),
                )
            coords_str = ", ".join(f"{c[0]} {c[1]}" for c in coords)
            zone.geometry = WKTElement(f"POLYGON(({coords_str}))", srid=4326)

    connection_properties = update_data.get("properties", zone.properties) or {}
    if updated_coordinates is None and (
        requested_zone_type != zone.zone_type
        or (
            "properties" in update_data
            and (
                (zone.properties or {}).get("connect_to_public_road") is True
                or connection_properties.get("connect_to_public_road") is True
            )
        )
    ):
        candidate_polygon = to_shape(zone.geometry)
        active_boundary = await _placement_boundary(
            db,
            zone.project_id,
            candidate_polygon,
            requested_zone_type,
            connection_properties,
        )
        _assert_optional_boundary_covers(
            active_boundary,
            candidate_polygon,
            detail="Move the street back inside the site before disabling its public-road connection.",
            zone_type=requested_zone_type,
            properties=connection_properties,
        )
    native_properties = update_data.get("properties", zone.properties) or {}
    try:
        validate_fit(requested_zone_type, native_properties, updated_coordinates or before_snapshot["coordinates"])
        if updated_coordinates and (
            native_properties.get("building_fit") or (zone.properties or {}).get("building_fit")
        ):
            await _assert_new_catalogue_building_clear(
                db,
                zone.project_id,
                requested_zone_type,
                Polygon(updated_coordinates),
                native_properties,
                editing_id=zone.id,
            )
        validate_custom_street(requested_zone_type, native_properties)
        check_studio_revision(zone.properties or {}, native_properties)
        if native_properties.get("studio_design") is not None:
            validate_studio_zone(
                requested_zone_type, native_properties, updated_coordinates or before_snapshot["coordinates"]
            )
        validate_brt_properties(native_properties)
        validate_tram_properties(native_properties)
        if is_native_tram(native_properties):
            tram_boundary = await _placement_boundary(
                db,
                zone.project_id,
                to_shape(zone.geometry),
                zone.zone_type,
                update_data.get("properties", zone.properties),
            )
            validate_tram_ground(native_properties, tram_boundary.properties if tram_boundary else None)
        validate_specialist_properties(native_properties)
        if requested_zone_type in ("road", "street", "path"):
            await _validate_elevated_rail_neighbours(
                db,
                zone.project_id,
                updated_coordinates or before_snapshot["coordinates"],
                native_properties,
                zone.id,
                zone_type=requested_zone_type,
            )
        if is_native_specialist(native_properties):
            specialist_boundary = await _placement_boundary(
                db,
                zone.project_id,
                to_shape(zone.geometry),
                zone.zone_type,
                update_data.get("properties", zone.properties),
            )
            validate_specialist_ground(
                native_properties, specialist_boundary.properties if specialist_boundary else None
            )
        if is_native_brt(native_properties):
            brt_boundary = await _placement_boundary(
                db,
                zone.project_id,
                to_shape(zone.geometry),
                zone.zone_type,
                update_data.get("properties", zone.properties),
            )
            validate_brt_ground(native_properties, brt_boundary.properties if brt_boundary else None)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if native_properties.get("green_space_native_layout") is not None:
        try:
            plan_native_park(Polygon(updated_coordinates or before_snapshot["coordinates"]), native_properties)
            native_boundary = await _placement_boundary(
                db,
                zone.project_id,
                to_shape(zone.geometry),
                zone.zone_type,
                update_data.get("properties", zone.properties),
            )
            _validate_park_ground(native_properties, native_boundary)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    if native_properties.get("pick_place_flexible_park") is not None:
        try:
            flexible_boundary = await _placement_boundary(
                db,
                zone.project_id,
                to_shape(zone.geometry),
                zone.zone_type,
                update_data.get("properties", zone.properties),
            )
            _validate_flexible_park(
                Polygon(updated_coordinates or before_snapshot["coordinates"]), native_properties, flexible_boundary
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    for field, value in update_data.items():
        setattr(zone, field, value)
    zone.updated_at = datetime.now(timezone.utc)

    before_coordinates = _open_ring(before_snapshot.get("coordinates"))
    after_coordinates = _open_ring(updated_coordinates or before_coordinates)
    try:
        before_source_hash = community_3d_source_hash(
            before_snapshot.get("zone_type"),
            Polygon(before_coordinates),
            before_snapshot.get("properties"),
        )
        after_source_hash = community_3d_source_hash(
            zone.zone_type,
            Polygon(after_coordinates),
            zone.properties,
        )
        compiled_source_changed = before_source_hash != after_source_hash
    except (TypeError, ValueError):
        # Invalid historical snapshots still fail closed for the coarse inputs
        # we can compare; current API coordinate validation prevents new ones.
        compiled_source_changed = bool(zone_geometry_changed or before_snapshot.get("zone_type") != zone.zone_type)
    if compiled_source_changed and mark_community_3d_stale(
        zone,
        reason="Authored zone changed; rebuild Community 3D before Direct rendering.",
    ):
        flag_modified(zone, "properties")

    if boundary_geometry_changed:
        await _invalidate_boundary_dependents(
            db,
            zone,
            previous_geometry=Polygon(before_coordinates),
            current_geometry=Polygon(after_coordinates),
        )

    source_identity_changed = _residual_source_identity(
        before_snapshot.get("zone_type"),
        before_snapshot.get("properties"),
    ) != _residual_source_identity(zone.zone_type, zone.properties)
    access_keys = (
        "pedestrian_building_entrance",
        "pedestrian_crossings",
        "custom_street_section",
        "pedestrian_park_entrance",
        "park_access_points",
        "development_selected_variant_id",
        "road_selected_variant_id",
        "green_space_selected_variant_id",
        "green_space_archetype_id",
        "park_terrain",
        "neighborhood_park_layout",
        "connect_to_public_road",
        "plan_centerline",
        "width",
        "development_archetype_id",
        "native_home_plot",
    )
    access_changed = any(
        (before_snapshot.get("properties") or {}).get(key) != (zone.properties or {}).get(key) for key in access_keys
    )
    residual_source_changed = bool(zone_geometry_changed or source_identity_changed or access_changed)
    if residual_source_changed:
        await _invalidate_residual_landscape(
            db,
            zone.project_id,
            changed_zone_id=zone.id,
            reason="Authored zone changed; rebuild Community 3D landscaping.",
            boundary=(
                zone
                if before_snapshot.get("zone_type") == "site_boundary" and zone.zone_type == "site_boundary"
                else None
            ),
        )

    await db.flush()

    # Propagate relevant property changes to linked building(s)
    if "properties" in update_data:
        new_props = update_data["properties"] or {}
        bids = zone.building_ids or ([str(zone.building_id)] if zone.building_id else [])
        if bids:
            for bid_str in bids:
                try:
                    b_result = await db.execute(select(Building).where(Building.id == uuid.UUID(str(bid_str))))
                    b = b_result.scalar_one_or_none()
                    if b:
                        if "height" in new_props and new_props["height"] is not None:
                            b.height_meters = new_props["height"]
                        if "floors" in new_props and new_props["floors"] is not None:
                            b.floor_count = new_props["floors"]
                        if "floor_height" in new_props and new_props["floor_height"] is not None:
                            b.floor_height_meters = new_props["floor_height"]
                        if "roof_style" in new_props and new_props["roof_style"] is not None:
                            b.roof_type = new_props["roof_style"]
                except Exception:
                    pass
            await db.flush()

    await db.refresh(zone)

    # Record history with before/after (skip during undo/redo)
    if not request.headers.get("x-skip-history"):
        changed = list(zone_in.model_dump(exclude_unset=True, exclude={"expected_updated_at"}).keys())
        desc_parts = ", ".join(changed[:3])
        await _record_zone_history(
            db,
            zone,
            "update",
            user,
            f"Updated {desc_parts}",
            previous_snapshot=before_snapshot,
        )

    response = _zone_to_response(zone)
    await db.commit()
    return response


@router.delete("/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_zone(
    zone_id: uuid.UUID,
    request: Request,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
    expected_updated_at: datetime | None = None,
):
    """Delete a site zone."""
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    # Check editor permission on parent project (admins bypass)
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized to delete zones in this project")

    await lock_residual_landscape_project(db, zone.project_id)
    await db.refresh(zone)
    _check_expected_zone_version(zone, expected_updated_at)

    if _is_project_site_boundary(zone):
        first = await _active_site_boundary(db, zone.project_id, for_update=True)
        scope = await _site_boundary_scope(db, zone.project_id, first)
        remaining = [to_shape(parcel.geometry) for parcel in scope if parcel.id != zone.id]
        if remaining:
            await _assert_boundary_covers_existing_zones(
                db,
                zone.project_id,
                remaining[0],
                other_boundaries=tuple(remaining[1:]),
            )

    # Record history before deletion (skip during undo/redo)
    if not request.headers.get("x-skip-history"):
        await _record_zone_history(
            db,
            zone,
            "delete",
            user,
            f"Deleted {zone.zone_type} zone{(' ' + zone.name) if zone.name else ''}",
        )

    if zone.zone_type != "site_boundary":
        await _invalidate_residual_landscape(
            db,
            zone.project_id,
            changed_zone_id=zone.id,
            reason="Authored zone deleted; rebuild Community 3D landscaping.",
        )

    await db.delete(zone)
    await db.commit()


def _parse_unit_count_from_text(text: str) -> int:
    """Parse unit count from description text like '10 homes', '5 houses', '20 units'."""
    if not text:
        return 0
    match = re.search(r"(\d+)\s*(homes?|houses?|units?|buildings?|townhomes?|condos?)", text, re.I)
    if match:
        return int(match.group(1))
    return 0


def _resolve_unit_count(zone: SiteZone) -> int:
    """Determine unit count from zone properties and description text, taking the max.

    Uses zone-type-aware defaults: development_area defaults to 10 (matching
    the frontend) since subdivisions are inherently multi-unit.
    """
    props = zone.properties or {}
    # Zone-type-aware default: development_area is inherently multi-unit
    default = 10 if zone.zone_type == "development_area" else 1
    prop_count = _safe_int(props.get("unit_count"), default)
    desc = props.get("description_text", "") or ""
    parsed_count = _parse_unit_count_from_text(desc)
    return max(prop_count, parsed_count, 1)


def _is_orientation_window_zone(zone: SiteZone, unit_count: int) -> bool:
    """Return True when this zone should expose orientation-window options."""
    if unit_count < 6:
        return False
    props = zone.properties or {}
    zone_type = str(zone.zone_type or "").lower()
    dev_type = str(props.get("development_type", zone_type) or zone_type).lower()
    return zone_type in ("residential", "development_area") or dev_type in ("residential", "mixed_use", "park_plaza")


def _estimate_zone_area_m2(zone: SiteZone) -> float:
    """Estimate zone area from geometry bounds (meters squared)."""
    try:
        shape = to_shape(zone.geometry)
        minx, miny, maxx, maxy = shape.bounds
        center_lat = (miny + maxy) / 2
        meters_per_deg_lon = METERS_PER_DEG_LAT * abs(math.cos(math.radians(center_lat)))
        width_m = abs(maxx - minx) * meters_per_deg_lon
        depth_m = abs(maxy - miny) * METERS_PER_DEG_LAT
        return width_m * depth_m
    except Exception:
        return 0.0


def _resolve_layout_option_count(zone: SiteZone, unit_count: int) -> int:
    """Choose number of preview options based on zone scale/type."""
    if not _is_orientation_window_zone(zone, unit_count):
        return 3

    area_ha = _estimate_zone_area_m2(zone) / 10000.0
    if unit_count >= 24 or area_ha >= 4.0:
        return 8
    if unit_count >= 12 or area_ha >= 2.0:
        return 6
    return 5


def compute_unit_positions(zone_geometry, unit_count: int):
    """Compute grid positions for N units within zone bounding box.

    Returns list of (cx, cy, cell_w, cell_h) tuples - center coordinates
    and cell dimensions in degrees.
    """
    shape = to_shape(zone_geometry)
    minx, miny, maxx, maxy = shape.bounds

    # Inset by margin (~5m in degrees)
    margin_deg = 0.000045
    minx += margin_deg
    miny += margin_deg
    maxx -= margin_deg
    maxy -= margin_deg

    # Ensure inset didn't collapse the box
    if maxx <= minx or maxy <= miny:
        # Fallback: use original bounds without margin
        minx, miny, maxx, maxy = shape.bounds

    cols = math.ceil(math.sqrt(unit_count))
    rows = math.ceil(unit_count / cols)

    cell_w = (maxx - minx) / cols
    cell_h = (maxy - miny) / rows

    positions = []
    for i in range(unit_count):
        row = i // cols
        col = i % cols
        cx = minx + (col + 0.5) * cell_w
        cy = miny + (row + 0.5) * cell_h
        positions.append((cx, cy, cell_w, cell_h))

    return positions


def _make_footprint_polygon(cx: float, cy: float, cell_w: float, cell_h: float, fill_ratio: float = 0.7) -> str:
    """Create a WKT POLYGON string for a rectangular footprint centered at (cx, cy)."""
    hw = cell_w * fill_ratio / 2
    hh = cell_h * fill_ratio / 2
    coords = [
        f"{cx - hw} {cy - hh}",
        f"{cx + hw} {cy - hh}",
        f"{cx + hw} {cy + hh}",
        f"{cx - hw} {cy + hh}",
        f"{cx - hw} {cy - hh}",
    ]
    return f"POLYGON(({', '.join(coords)}))"


def _make_rotated_footprint(
    cx: float,
    cy: float,
    half_w_m: float,
    half_h_m: float,
    rotation_deg: float,
    center_lat: float = 0.0,
) -> str:
    """Create a WKT POLYGON for a rotated rectangular footprint centered at (cx, cy).

    half_w_m/half_h_m are half-dimensions in METERS.
    Rotation is performed in meter space to avoid distortion from non-uniform
    degree scaling at high latitudes, then converted to degree offsets.
    """
    # Build corners in meter space and rotate there
    corners_m = [
        (-half_w_m, -half_h_m),
        (half_w_m, -half_h_m),
        (half_w_m, half_h_m),
        (-half_w_m, half_h_m),
    ]

    rad = math.radians(rotation_deg)
    cos_r = math.cos(rad)
    sin_r = math.sin(rad)

    m_per_deg_lon = METERS_PER_DEG_LAT * abs(math.cos(math.radians(center_lat or cy)))

    rotated = []
    for dx_m, dy_m in corners_m:
        # Rotate in meter space
        rx_m = dx_m * cos_r - dy_m * sin_r
        ry_m = dx_m * sin_r + dy_m * cos_r
        # Convert rotated meter offsets to degree offsets
        d_lon = rx_m / m_per_deg_lon
        d_lat = ry_m / METERS_PER_DEG_LAT
        rotated.append(f"{cx + d_lon} {cy + d_lat}")
    # Close polygon
    rotated.append(rotated[0])

    return f"POLYGON(({', '.join(rotated)}))"


METERS_PER_DEG_LAT = 111320


def _m_to_deg_lon(m: float, lat: float) -> float:
    return m / (METERS_PER_DEG_LAT * abs(math.cos(math.radians(lat))))


def _m_to_deg_lat(m: float) -> float:
    return m / METERS_PER_DEG_LAT


async def _generate_layout_for_zone(
    zone: SiteZone,
    unit_count: int,
    all_zones: list | None = None,
) -> "SiteLayoutResponse":
    """Call LayoutPlanner to generate an AI-powered site layout for a zone.

    Falls back to algorithmic layout if AI is unavailable.
    """
    shape = to_shape(zone.geometry)
    if not isinstance(shape, Polygon):
        # If geometry is not a polygon, convert bounds to polygon
        minx, miny, maxx, maxy = shape.bounds
        shape = Polygon([(minx, miny), (maxx, miny), (maxx, maxy), (minx, maxy)])

    props = zone.properties or {}

    # Build neighbor context
    neighbors = None
    if all_zones:
        neighbors = []
        for other in all_zones:
            if other.id == zone.id:
                continue
            neighbors.append(
                {
                    "zone_type": other.zone_type,
                    "name": other.name,
                }
            )

    planner = LayoutPlanner()
    layout = await planner.generate_layout(
        zone_polygon=shape,
        zone_type=zone.zone_type,
        unit_count=unit_count,
        properties=props,
        neighbors=neighbors,
    )
    return layout


# =============================================================================
# Layout Preview + Apply Endpoints
# =============================================================================


@router.post("/{zone_id}/preview-layouts", response_model=LayoutPreviewResponse)
async def preview_layouts(
    zone_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Generate multiple layout options for a multi-unit zone without creating buildings.

    Returns multiple layout strategies for the user to compare and choose from.
    Pure read-only preview - does NOT modify any records.
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    if zone.zone_type not in ("building", "residential", "development_area"):
        raise HTTPException(
            status_code=400,
            detail="Only building, residential, or development_area zones support layout preview",
        )

    # Check editor permission
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    unit_count = max(_resolve_unit_count(zone), 1)
    option_count = _resolve_layout_option_count(zone, unit_count)

    # Generate layout options
    shape = to_shape(zone.geometry)
    props = zone.properties or {}

    # Gather neighbor context with geometry
    all_zones_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == zone.project_id,
            SiteZone.id != zone.id,
        )
    )
    all_zones = all_zones_result.scalars().all()
    neighbors = _build_neighbor_list(all_zones)

    # Find parent site_boundary OSM context for any zone inside a boundary
    reference_context = None
    for z in all_zones:
        if z.zone_type == "site_boundary":
            z_props = z.properties or {}
            if "_osm_context" in z_props:
                reference_context = z_props["_osm_context"]
                break

    planner = LayoutPlanner()
    options = await planner.generate_layout_options(
        zone_polygon=shape,
        zone_type=zone.zone_type,
        unit_count=unit_count,
        properties=props,
        neighbors=neighbors if neighbors else None,
        count=option_count,
        reference_context=reference_context,
    )

    return LayoutPreviewResponse(
        options=options,
        zone_id=str(zone_id),
    )


@router.post("/{zone_id}/render-layout-preview")
async def render_layout_preview(
    zone_id: uuid.UUID,
    body: dict,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Generate an AI-rendered 2D preview image for a layout option using Gemini.

    Accepts a layout option and returns a URL to the rendered PNG image.
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    # Check editor permission
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    # Parse layout from body
    layout_data = body.get("layout")
    if not layout_data:
        raise HTTPException(status_code=400, detail="Missing 'layout' in request body")

    try:
        option = SiteLayoutOption(**layout_data)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid layout data: {e}")

    shape = to_shape(zone.geometry)
    props = zone.properties or {}

    # Gather full site context for realistic rendering
    all_zones_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == zone.project_id,
            SiteZone.id != zone.id,
        )
    )
    all_zones = all_zones_result.scalars().all()
    neighbors = _build_neighbor_list(all_zones)

    reference_context = None
    for z in all_zones:
        if z.zone_type == "site_boundary":
            z_props = z.properties or {}
            if "_osm_context" in z_props:
                reference_context = z_props["_osm_context"]
                break

    try:
        from app.services.layout_planner import _upload_image_to_storage

        planner = LayoutPlanner()
        image_bytes = await planner.generate_layout_preview_image(
            shape,
            option,
            props,
            neighbors=neighbors if neighbors else None,
            reference_context=reference_context,
        )

        # Upload to MinIO
        preview_key = f"projects/{zone.project_id}/layout-previews/{zone_id}_{uuid.uuid4()}.png"
        _upload_image_to_storage(preview_key, image_bytes, "image/png")

        # Return API-relative URL (proxied through /api/v1/files/)
        image_url = f"/api/v1/files/{preview_key}"

        # Save to preview history (include layout data so user can re-apply later)
        await _append_preview_history(
            zone,
            db,
            image_url=image_url,
            label=option.option_label or f"Option {option.option_index + 1}",
            strategy=option.layout_strategy,
            preview_type="layout",
            option_index=option.option_index,
            layout_data={
                "option_index": option.option_index,
                "option_label": option.option_label,
                "buildings": [b.dict() if hasattr(b, "dict") else b for b in option.buildings],
                "roads": [r.dict() if hasattr(r, "dict") else r for r in option.roads],
                "green_spaces": [g.dict() if hasattr(g, "dict") else g for g in option.green_spaces],
                "layout_strategy": option.layout_strategy,
                "reasoning": option.reasoning,
                "density_achieved": option.density_achieved,
                "orientation_deg": option.orientation_deg,
                "orientation_mode": option.orientation_mode,
            },
        )
        await db.commit()

        return {"image_url": image_url, "zone_id": str(zone_id)}
    except Exception as e:
        logger.error("Layout preview image generation failed for zone %s: %s", zone_id, e)
        raise HTTPException(status_code=500, detail=f"Image generation failed: {e}")


@router.post("/{zone_id}/render-site-preview")
async def render_site_preview(
    zone_id: uuid.UUID,
    body: dict,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Generate an AI-rendered 2D preview image for the ENTIRE site boundary.

    Takes combined layout data from all buildable zones and renders one
    comprehensive aerial view of the whole site including existing infrastructure.
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    boundary_zone = result.scalar_one_or_none()
    if not boundary_zone:
        raise HTTPException(status_code=404, detail="Zone not found")
    if boundary_zone.zone_type != "site_boundary":
        raise HTTPException(status_code=400, detail="Zone must be a site_boundary")

    # Check editor permission
    proj_result = await db.execute(select(Project).where(Project.id == boundary_zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == boundary_zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    # Parse zone_layouts: { zoneId: LayoutOption }
    zone_layouts = body.get("zone_layouts")
    option_index = body.get("option_index", 0)
    if not zone_layouts:
        raise HTTPException(status_code=400, detail="Missing 'zone_layouts' in request body")

    # Load all contained zones
    all_zones_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == boundary_zone.project_id,
        )
    )
    all_zones = all_zones_result.scalars().all()

    # Build zone lookup and parse layout options
    zone_lookup = {str(z.id): z for z in all_zones}
    parsed_layouts = []
    for zid, layout_data in zone_layouts.items():
        zone_obj = zone_lookup.get(zid)
        if not zone_obj:
            continue
        try:
            option = SiteLayoutOption(**layout_data)
            shape = to_shape(zone_obj.geometry)
            parsed_layouts.append(
                {
                    "zone": zone_obj,
                    "shape": shape,
                    "option": option,
                    "properties": zone_obj.properties or {},
                }
            )
        except Exception as e:
            logger.warning("Skipping zone %s: invalid layout data: %s", zid, e)

    # Gather non-buildable zones (roads, green spaces, water, parking)
    non_buildable = []
    # Gather buildable zones that don't have layouts (their properties/descriptions still matter)
    buildable_without_layouts = []
    layout_zone_ids = set(zone_layouts.keys())
    for z in all_zones:
        if str(z.id) == str(zone_id):
            continue  # skip the boundary itself
        if z.zone_type in ("road", "green_space", "water", "parking"):
            try:
                shape = to_shape(z.geometry)
                non_buildable.append(
                    {
                        "zone_type": z.zone_type,
                        "shape": shape,
                        "properties": z.properties or {},
                        "name": z.name,
                        "zone_id": str(z.id),
                    }
                )
            except Exception:
                pass
        elif z.zone_type in ("building", "residential", "development_area") and str(z.id) not in layout_zone_ids:
            # Buildable zone without a generated layout - still include its properties
            try:
                shape = to_shape(z.geometry)
                buildable_without_layouts.append(
                    {
                        "zone": z,
                        "shape": shape,
                        "properties": z.properties or {},
                    }
                )
            except Exception:
                pass

    boundary_shape = to_shape(boundary_zone.geometry)
    boundary_props = boundary_zone.properties or {}
    reference_context = boundary_props.get("_osm_context")

    # Parse optional map screenshots (base64 data URLs from frontend canvas capture)
    map_screenshots = None
    satellite_b64 = body.get("map_screenshot_satellite")
    zones_b64 = body.get("map_screenshot_with_zones")
    if satellite_b64 and zones_b64:
        map_screenshots = {"satellite": satellite_b64, "with_zones": zones_b64}

    # Parse optional zone metadata (colors, names, types for prompt context)
    zone_meta = body.get("zone_meta", {})

    try:
        from app.services.layout_planner import _upload_image_to_storage

        planner = LayoutPlanner()
        image_bytes = await planner.generate_site_preview_image(
            boundary_polygon=boundary_shape,
            zone_layouts=parsed_layouts,
            non_buildable_zones=non_buildable,
            reference_context=reference_context,
            map_screenshots=map_screenshots,
            zone_meta=zone_meta,
            buildable_without_layouts=buildable_without_layouts,
        )

        # Upload to MinIO
        preview_key = f"projects/{boundary_zone.project_id}/site-previews/{zone_id}_{option_index}_{uuid.uuid4()}.png"
        _upload_image_to_storage(preview_key, image_bytes, "image/png")

        # Return API-relative URL (proxied through /api/v1/files/)
        image_url = f"/api/v1/files/{preview_key}"

        # Build per-zone layout data for history (so user can re-apply later)
        zone_layouts_for_history = {}
        for zid, layout_dict in zone_layouts.items():
            try:
                opt = SiteLayoutOption(**layout_dict) if isinstance(layout_dict, dict) else layout_dict
                zone_layouts_for_history[zid] = {
                    "option_index": opt.option_index,
                    "option_label": opt.option_label,
                    "buildings": [b.dict() if hasattr(b, "dict") else b for b in opt.buildings],
                    "roads": [r.dict() if hasattr(r, "dict") else r for r in opt.roads],
                    "green_spaces": [g.dict() if hasattr(g, "dict") else g for g in opt.green_spaces],
                    "layout_strategy": opt.layout_strategy,
                    "reasoning": opt.reasoning,
                    "density_achieved": opt.density_achieved,
                    "orientation_deg": opt.orientation_deg,
                    "orientation_mode": opt.orientation_mode,
                }
            except Exception:
                pass

        # Save to preview history on the boundary zone
        await _append_preview_history(
            boundary_zone,
            db,
            image_url=image_url,
            label=f"Site Preview (option {option_index + 1})",
            strategy="site_preview",
            preview_type="site",
            option_index=option_index,
            layout_data={"zone_layouts": zone_layouts_for_history} if zone_layouts_for_history else None,
        )
        await db.commit()

        return {
            "image_url": image_url,
            "zone_id": str(zone_id),
            "option_index": option_index,
        }
    except Exception as e:
        logger.error("Site preview image generation failed for boundary %s: %s", zone_id, e)
        raise HTTPException(status_code=500, detail=f"Image generation failed: {e}")


@router.post("/{zone_id}/apply-layout", response_model=BuildingResponse)
async def apply_layout(
    zone_id: uuid.UUID,
    body: ApplyLayoutRequest,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Apply a chosen layout option to a zone, creating Building records.

    Takes the chosen layout from a preview and creates Building records.
    Does NOT queue 3D generation - user triggers that separately.
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    if zone.zone_type not in ("building", "residential", "development_area"):
        raise HTTPException(
            status_code=400,
            detail="Only building, residential, or development_area zones can apply layouts",
        )

    # Check editor permission
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    await lock_residual_landscape_project(db, zone.project_id)
    await db.refresh(zone)

    # If zone already has linked buildings, delete them first (re-applying layout)
    if zone.building_ids:
        for old_bid in _normalize_building_ids(zone.building_ids):
            old_result = await db.execute(select(Building).where(Building.id == old_bid))
            old_building = old_result.scalar_one_or_none()
            if old_building:
                await db.delete(old_building)
        zone.building_id = None
        zone.building_ids = []
        await db.flush()

    layout = body.layout
    props = zone.properties or {}

    # Create buildings from the chosen layout
    shape = to_shape(zone.geometry)
    centroid = shape.centroid
    center_lat = centroid.y
    all_building_ids: list[str] = []
    first_building = None

    for i, lb in enumerate(layout.buildings):
        abs_cx = centroid.x + lb.center_x
        abs_cy = centroid.y + lb.center_y

        footprint_wkt = _make_rotated_footprint(
            abs_cx, abs_cy, lb.width_m / 2, lb.depth_m / 2, lb.rotation_deg, center_lat
        )

        building = Building(
            project_id=zone.project_id,
            name=lb.name or f"{zone.name or 'Unit'} #{i + 1}",
            footprint=WKTElement(footprint_wkt, srid=4326),
            height_meters=lb.height_m if lb.height_m is not None else _safe_optional_float(props.get("height")),
            floor_count=lb.floors if lb.floors is not None else _safe_optional_int(props.get("floors")),
            roof_type=props.get("roof_style"),
            rotation_degrees=lb.rotation_deg,
            generation_prompt=lb.description or props.get("description_text") or "",
            specifications={
                **_base_building_specifications(props, lb.description or props.get("description_text")),
                "building_type": lb.building_type,
                "style": lb.style,
                "width_m": lb.width_m,
                "depth_m": lb.depth_m,
            },
        )
        db.add(building)
        await db.flush()
        await db.refresh(building)
        all_building_ids.append(str(building.id))

        if i == 0:
            first_building = building

    if not first_building:
        raise HTTPException(status_code=500, detail="Layout contained no valid buildings")

    # Store layout metadata in zone properties
    updated_props = dict(props)
    updated_props["_saved_layout"] = layout.model_dump()
    updated_props["_layout_strategy"] = layout.layout_strategy
    updated_props["_layout_reasoning"] = layout.reasoning
    updated_props["_layout_roads"] = [r.model_dump() for r in layout.roads]
    updated_props["_layout_green_spaces"] = [g.model_dump() for g in layout.green_spaces]
    if layout.density_achieved:
        updated_props["_layout_density"] = layout.density_achieved
    zone.properties = updated_props
    if mark_community_3d_stale(
        zone,
        reason="Building layout changed; rebuild Community 3D before Direct rendering.",
    ):
        flag_modified(zone, "properties")

    # Link zone to all buildings
    zone.building_id = first_building.id
    zone.building_ids = all_building_ids
    await db.flush()

    return _building_to_response(first_building)


@router.post("/{zone_id}/regenerate-layout", response_model=LayoutPreviewResponse)
async def regenerate_layout(
    zone_id: uuid.UUID,
    body: RegenerateLayoutRequest,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Regenerate layout with locked layers preserved.

    Keeps locked roads/buildings/green_spaces from the current layout
    and generates new elements around them.
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    if zone.zone_type not in ("building", "residential", "development_area"):
        raise HTTPException(
            status_code=400,
            detail="Only building, residential, or development_area zones support layout regeneration",
        )

    # Check editor permission
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    unit_count = _resolve_unit_count(zone)
    option_count = _resolve_layout_option_count(zone, unit_count)
    shape = to_shape(zone.geometry)
    props = zone.properties or {}

    # Build locked layers from existing layout data
    locked_layers = None
    existing_roads = props.get("_layout_roads", [])
    existing_green_spaces = props.get("_layout_green_spaces", [])

    if body.locked_roads or body.locked_buildings or body.locked_green_spaces:
        locked_layers = {
            "roads": [existing_roads[i] for i in body.locked_roads if i < len(existing_roads)],
            "buildings": [],  # Building positions from last applied layout
            "green_spaces": [
                existing_green_spaces[i] for i in body.locked_green_spaces if i < len(existing_green_spaces)
            ],
        }

    # Gather neighbor context and reference context
    all_zones_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == zone.project_id,
            SiteZone.id != zone.id,
        )
    )
    all_zones = all_zones_result.scalars().all()
    neighbors = _build_neighbor_list(all_zones)

    reference_context = None
    for z in all_zones:
        if z.zone_type == "site_boundary":
            z_props = z.properties or {}
            if "_osm_context" in z_props:
                reference_context = z_props["_osm_context"]
                break

    planner = LayoutPlanner()
    options = await planner.generate_layout_options(
        zone_polygon=shape,
        zone_type=zone.zone_type,
        unit_count=unit_count,
        properties=props,
        neighbors=neighbors if neighbors else None,
        count=option_count,
        reference_context=reference_context,
        locked_layers=locked_layers,
    )

    return LayoutPreviewResponse(
        options=options,
        zone_id=str(zone_id),
    )


@router.post("/{zone_id}/create-building", response_model=BuildingResponse)
async def create_building_from_zone(
    zone_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Auto-create Building record(s) from a zone's geometry and properties.

    For residential zones with unit_count > 1, creates N buildings in a grid
    layout within the zone, all sharing the same model after generation.
    Returns the first building (the one that triggers AI generation).
    """
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    if zone.zone_type not in ("building", "residential", "development_area"):
        raise HTTPException(
            status_code=400,
            detail="Only building or residential zones can create buildings",
        )

    # Check editor permission on parent project (admins bypass)
    proj_result = await db.execute(select(Project).where(Project.id == zone.project_id))
    project = proj_result.scalar_one_or_none()
    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == zone.project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    # If zone already has linked buildings, return the first one
    if zone.building_id:
        existing = await db.execute(select(Building).where(Building.id == zone.building_id))
        building = existing.scalar_one_or_none()
        if building:
            return _building_to_response(building)

    # Extract properties from zone
    props = zone.properties or {}
    unit_count = _resolve_unit_count(zone)

    if unit_count <= 1:
        # Single building - original behavior
        building = Building(
            project_id=zone.project_id,
            name=zone.name or "Building from Zone",
            footprint=zone.geometry,
            height_meters=_safe_optional_float(props.get("height")),
            floor_count=_safe_optional_int(props.get("floors")),
            roof_type=props.get("roof_style"),
            specifications=_base_building_specifications(props),
        )
        db.add(building)
        await db.flush()
        await db.refresh(building)

        zone.building_id = building.id
        zone.building_ids = [str(building.id)]
        await db.flush()

        return _building_to_response(building)

    # Multi-unit: generate AI-powered layout (falls back to algorithmic)
    try:
        layout = await _generate_layout_for_zone(zone, unit_count)
    except Exception as e:
        logger.warning("Layout generation failed for zone %s, falling back to grid: %s", zone_id, e)
        # Last-resort fallback to old grid
        grid_positions = compute_unit_positions(zone.geometry, unit_count)
        all_building_ids_fallback: list[str] = []
        first_building_fallback = None
        for i, (cx, cy, cell_w, cell_h) in enumerate(grid_positions):
            footprint_wkt = _make_footprint_polygon(cx, cy, cell_w, cell_h)
            building = Building(
                project_id=zone.project_id,
                name=f"{zone.name or 'Unit'} #{i + 1}",
                footprint=WKTElement(footprint_wkt, srid=4326),
                height_meters=_safe_optional_float(props.get("height")),
                floor_count=_safe_optional_int(props.get("floors")),
                roof_type=props.get("roof_style"),
                specifications=_base_building_specifications(props),
            )
            db.add(building)
            await db.flush()
            await db.refresh(building)
            all_building_ids_fallback.append(str(building.id))
            if i == 0:
                first_building_fallback = building
        zone.building_id = first_building_fallback.id
        zone.building_ids = all_building_ids_fallback
        await db.flush()
        return _building_to_response(first_building_fallback)

    # Use AI-generated layout to create buildings
    shape = to_shape(zone.geometry)
    centroid = shape.centroid
    center_lat = centroid.y
    all_building_ids: list[str] = []
    first_building = None

    for i, lb in enumerate(layout.buildings):
        abs_cx = centroid.x + lb.center_x
        abs_cy = centroid.y + lb.center_y

        footprint_wkt = _make_rotated_footprint(
            abs_cx, abs_cy, lb.width_m / 2, lb.depth_m / 2, lb.rotation_deg, center_lat
        )

        building = Building(
            project_id=zone.project_id,
            name=f"{zone.name or 'Unit'} #{i + 1}",
            footprint=WKTElement(footprint_wkt, srid=4326),
            height_meters=lb.height_m if lb.height_m is not None else _safe_optional_float(props.get("height")),
            floor_count=lb.floors if lb.floors is not None else _safe_optional_int(props.get("floors")),
            roof_type=props.get("roof_style"),
            rotation_degrees=lb.rotation_deg,
            specifications={
                **_base_building_specifications(props),
                "building_type": lb.building_type,
                "width_m": lb.width_m,
                "depth_m": lb.depth_m,
            },
        )
        db.add(building)
        await db.flush()
        await db.refresh(building)
        all_building_ids.append(str(building.id))

        if i == 0:
            first_building = building

    if not first_building:
        raise HTTPException(status_code=500, detail="Layout generation produced no valid buildings")

    # Store layout metadata in zone properties
    updated_props = dict(props)
    updated_props["_layout_strategy"] = layout.layout_strategy
    updated_props["_layout_reasoning"] = layout.reasoning
    updated_props["_layout_roads"] = [r.model_dump() for r in layout.roads]
    updated_props["_layout_green_spaces"] = [g.model_dump() for g in layout.green_spaces]
    if layout.density_achieved:
        updated_props["_layout_density"] = layout.density_achieved
    zone.properties = updated_props

    # Link zone to all buildings
    zone.building_id = first_building.id
    zone.building_ids = all_building_ids
    await db.flush()

    return _building_to_response(first_building)


# =============================================================================
# AI Prompt Composition
# =============================================================================


def compose_zone_prompt(zone: SiteZone, all_zones: list | None = None, site_context: dict | None = None) -> str:
    """Build a rich AI generation prompt from zone properties.

    Includes building type, dimensions from geometry, height/floors,
    facade material, roof style, user description, neighbor context,
    and quality directives for walkthrough-grade models.

    When unit_count > 1, the prompt asks for a single representative
    home suitable for instancing, not an aerial view of a subdivision.

    If site_context is provided, appends a SITE CONTEXT section with
    sibling zone details (types, aesthetics, heights, materials) and
    OSM infrastructure summary (buildings by type, roads by type).
    """
    props = zone.properties or {}
    parts: list[str] = []

    # Determine unit count
    unit_count = _resolve_unit_count(zone)

    # 1. Building type + aesthetic
    aesthetic = props.get("development_aesthetic", "")
    dev_type = props.get("development_type", zone.zone_type)
    aesthetic_label = aesthetic.replace("_", " ").title() if aesthetic else ""
    type_label = dev_type.replace("_", " ").title()
    if unit_count > 1:
        if aesthetic_label:
            parts.append(
                f"A single {aesthetic_label} {type_label} home suitable for a neighborhood of {unit_count} homes"
            )
        else:
            parts.append(f"A single {type_label} home suitable for a neighborhood of {unit_count} homes")
    elif aesthetic_label:
        parts.append(f"A {aesthetic_label} {type_label} building")
    else:
        parts.append(f"A {type_label} building")

    aesthetic_category = props.get("development_aesthetic_category", "")
    if isinstance(aesthetic_category, str) and aesthetic_category.strip():
        parts.append(f"Aesthetic category: {aesthetic_category.replace('_', ' ').title()}")

    selected_reference = props.get("development_selected_reference")
    if isinstance(selected_reference, dict):
        ref_label = selected_reference.get("label")
        if isinstance(ref_label, str) and ref_label.strip():
            parts.append(f"Archetype reference: {ref_label}")

    archetype_label = props.get("development_archetype_label")
    if isinstance(archetype_label, str) and archetype_label.strip():
        parts.append(f"Archetype profile: {archetype_label}")

    style_profile = props.get("development_style_profile")
    if isinstance(style_profile, dict):
        materials = style_profile.get("materials")
        if isinstance(materials, list):
            valid_materials = [str(item).strip() for item in materials if str(item).strip()]
            if valid_materials:
                parts.append(f"Style materials: {', '.join(valid_materials)}")
        for key, label in (
            ("massing", "Style massing"),
            ("facadeRhythm", "Facade rhythm"),
            ("roofForm", "Roof form"),
            ("frontageType", "Frontage type"),
            ("articulation", "Articulation"),
            ("publicRealm", "Public realm intent"),
        ):
            value = style_profile.get(key)
            if isinstance(value, str) and value.strip():
                parts.append(f"{label}: {value.strip()}")

    generation_style_input = props.get("generation_style_input")
    if isinstance(generation_style_input, dict):
        subcategory = generation_style_input.get("buildingSubcategory")
        if isinstance(subcategory, str) and subcategory.strip():
            parts.append(f"Building subcategory: {subcategory.replace('_', ' ')}")

    # 2. Dimensions from PostGIS geometry
    try:
        shape = to_shape(zone.geometry)
        bounds = shape.bounds  # (minx, miny, maxx, maxy)
        # Approximate width and depth in meters
        center_lat = (bounds[1] + bounds[3]) / 2
        meters_per_deg_lon = 111320 * abs(__import__("math").cos(__import__("math").radians(center_lat)))
        meters_per_deg_lat = 111320
        width_m = abs(bounds[2] - bounds[0]) * meters_per_deg_lon
        depth_m = abs(bounds[3] - bounds[1]) * meters_per_deg_lat
        area_m2 = width_m * depth_m
        if width_m > 1 and depth_m > 1:
            parts.append(
                f"Building footprint approximately {width_m:.0f}m wide by "
                f"{depth_m:.0f}m deep ({area_m2:.0f} sq meters)"
            )
    except Exception:
        pass

    # 3. Height / floors
    floors = props.get("floors")
    height = props.get("height")
    floor_height = props.get("floor_height", 3)
    if floors and height:
        parts.append(f"{floors} stories tall ({height}m total height), " f"each floor {floor_height}m high")
    elif floors:
        total = floors * floor_height
        parts.append(f"{floors} stories tall ({total}m total height), " f"each floor {floor_height}m high")

    # 4. Facade material + roof style
    facade = props.get("facade_material")
    roof = props.get("roof_style")
    if facade and roof:
        parts.append(f"{facade} facade material, {roof} roof style")
    elif facade:
        parts.append(f"{facade} facade material")
    elif roof:
        parts.append(f"{roof} roof style")

    # 5. User description text (pass through verbatim)
    desc = props.get("description_text")
    if desc:
        parts.append(desc)

    # 6. Neighbor context
    if all_zones:
        try:
            neighbor_types: set[str] = set()
            for other in all_zones:
                if other.id == zone.id:
                    continue
                if other.geometry is not None:
                    neighbor_types.add(other.zone_type.replace("_", " "))
            if neighbor_types:
                parts.append(f"Surrounded by: {', '.join(sorted(neighbor_types))}")
        except Exception:
            pass

    # 7. Quality directives
    if unit_count > 1:
        parts.append(
            "Realistic architectural style with detailed facade, visible windows, "
            "entrance doors, and appropriate material textures. "
            "Suitable for close-up walkthrough viewing. "
            "Single standalone unit, no surrounding buildings or landscape, "
            "no background or ground plane."
        )
    else:
        parts.append(
            "Realistic architectural style with detailed facade, visible windows, "
            "entrance doors, and appropriate material textures. "
            "Suitable for close-up walkthrough viewing. "
            "Single standalone building, no background or ground plane."
        )

    # 8. Site context (boundary-scoped)
    if site_context:
        ctx_parts: list[str] = []
        # Sibling zones summary
        sibling_zones = site_context.get("sibling_zones", [])
        if sibling_zones:
            zone_summaries = []
            for sz in sibling_zones:
                desc = sz.get("zone_type", "").replace("_", " ").title()
                if sz.get("aesthetic"):
                    desc = f"{sz['aesthetic'].replace('_', ' ').title()} {desc}"
                if sz.get("height"):
                    desc += f" ({sz['height']}m)"
                if sz.get("facade_material"):
                    desc += f", {sz['facade_material']}"
                zone_summaries.append(desc)
            ctx_parts.append(f"Sibling zones in the site: {'; '.join(zone_summaries)}")
        # OSM buildings summary
        osm_buildings = site_context.get("osm_buildings", {})
        if osm_buildings.get("count"):
            osm_desc = f"{osm_buildings['count']} existing buildings nearby"
            if osm_buildings.get("avg_height"):
                osm_desc += f" (avg height {osm_buildings['avg_height']:.0f}m)"
            by_type = osm_buildings.get("by_type", {})
            if by_type:
                type_parts = [f"{v} {k}" for k, v in sorted(by_type.items(), key=lambda x: -x[1])[:5]]
                osm_desc += f" - {', '.join(type_parts)}"
            ctx_parts.append(osm_desc)
        # OSM roads summary
        osm_roads = site_context.get("osm_roads", {})
        if osm_roads.get("count"):
            road_desc = f"{osm_roads['count']} existing roads nearby"
            named = osm_roads.get("named_roads", [])
            if named:
                road_desc += f" including {', '.join(named[:5])}"
            ctx_parts.append(road_desc)
        if ctx_parts:
            parts.append("SITE CONTEXT: " + ". ".join(ctx_parts))

        # Urban DNA planning directives (applied scenario) â€” advisory guidance
        # the planning-agent panel produced; the layout engine still draws.
        directives = site_context.get("planning_directives")
        if isinstance(directives, dict) and directives.get("parameters"):
            directive_bits = [
                f"{key.replace('_', ' ')}: {value}"
                for key, value in directives["parameters"].items()
                if value is not None and key != "description_text"
            ]
            brief = directives["parameters"].get("description_text")
            directive_text = f"PLANNING DIRECTIVES (applied scenario '{directives.get('label', '')}'): " + "; ".join(
                directive_bits
            )
            if brief:
                directive_text += f". Design brief: {brief}"
            if directives.get("narrative"):
                directive_text += f". Scenario intent: {directives['narrative']}"
            parts.append(directive_text)

    return ". ".join(parts)


# =============================================================================
# Boundary Analysis
# =============================================================================


def _build_site_context(boundary_zone: SiteZone, contained_zones: list[SiteZone]) -> dict:
    """Build a site_context dict from a boundary zone and its contained zones."""
    sibling_zones = []
    for z in contained_zones:
        if z.id == boundary_zone.id:
            continue
        zp = z.properties or {}
        sibling_zones.append(
            {
                "zone_type": z.zone_type,
                "name": z.name,
                "aesthetic": zp.get("development_aesthetic"),
                "height": zp.get("height"),
                "floors": zp.get("floors"),
                "facade_material": zp.get("facade_material"),
                "description": zp.get("description_text"),
            }
        )

    # Extract OSM context from boundary properties (stored during creation as _osm_context)
    # Summarize raw arrays into prompt-friendly dicts
    boundary_props = boundary_zone.properties or {}
    osm_ctx = boundary_props.get("_osm_context", {})

    osm_buildings_summary = {}
    raw_buildings = osm_ctx.get("buildings", [])
    if raw_buildings and isinstance(raw_buildings, list):
        heights = [b.get("height_m") for b in raw_buildings if b.get("height_m")]
        by_type: dict[str, int] = {}
        for b in raw_buildings:
            bt = b.get("building_type", "unknown")
            by_type[bt] = by_type.get(bt, 0) + 1
        osm_buildings_summary = {
            "count": len(raw_buildings),
            "avg_height": round(sum(heights) / len(heights), 1) if heights else None,
            "by_type": by_type,
        }

    osm_roads_summary = {}
    raw_roads = osm_ctx.get("roads", [])
    if raw_roads and isinstance(raw_roads, list):
        named = list({r.get("name") for r in raw_roads if r.get("name")})
        by_road_type: dict[str, int] = {}
        for r in raw_roads:
            rt = r.get("road_type", "unknown")
            by_road_type[rt] = by_road_type.get(rt, 0) + 1
        osm_roads_summary = {
            "count": len(raw_roads),
            "named_roads": sorted(named),
            "by_type": by_road_type,
        }

    context = {
        "sibling_zones": sibling_zones,
        "osm_buildings": osm_buildings_summary,
        "osm_roads": osm_roads_summary,
    }

    # Urban DNA planning directives (written by POST /urban-dna/scenarios/{id}/apply).
    # Absent for zones that never applied a scenario â€” output is unchanged then.
    directives = boundary_props.get("_urban_dna_directives")
    if isinstance(directives, dict) and directives.get("parameters"):
        context["planning_directives"] = directives

    return context


def _compute_zone_area(zone: SiteZone) -> float:
    """Compute approximate area in m^2 from zone geometry."""
    try:
        shape = to_shape(zone.geometry)
        bounds = shape.bounds
        center_lat = (bounds[1] + bounds[3]) / 2
        meters_per_deg_lon = 111320 * abs(math.cos(math.radians(center_lat)))
        meters_per_deg_lat = 111320
        width_m = abs(bounds[2] - bounds[0]) * meters_per_deg_lon
        depth_m = abs(bounds[3] - bounds[1]) * meters_per_deg_lat
        return width_m * depth_m
    except Exception:
        return 0.0


@router.get("/{zone_id}/boundary-analysis")
async def boundary_analysis(
    zone_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_current_user),
    share_token: str | None = None,
):
    """Analyze a site boundary: find all zones within it and return summary."""
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    boundary = result.scalar_one_or_none()
    if not boundary:
        raise HTTPException(status_code=404, detail="Zone not found")
    await check_project_read_access(boundary.project_id, user, db, share_token)
    if boundary.zone_type != "site_boundary":
        raise HTTPException(status_code=400, detail="Zone is not a site_boundary")
    if (
        not getattr(boundary, "is_active_boundary", True)
        and (boundary.properties or {}).get("site_boundary_role") != "additional"
    ):
        raise HTTPException(status_code=409, detail="Zone is not the active site boundary")

    # The site plan is a strict boundary-owned composition. Merely crossing the
    # edge is not enough to participate in analysis or downstream generation.
    contained_result = await db.execute(
        select(SiteZone).where(
            SiteZone.project_id == boundary.project_id,
            SiteZone.id != boundary.id,
            ST_CoveredBy(SiteZone.geometry, boundary.geometry),
        )
    )
    contained_zones = contained_result.scalars().all()

    # Build zone details for response
    zone_details = []
    type_counts: dict[str, int] = {}
    for z in contained_zones:
        zp = z.properties or {}
        zone_details.append(
            {
                "id": str(z.id),
                "name": z.name,
                "zone_type": z.zone_type,
                "color": z.color,
                "properties": zp,
                "area_m2": _compute_zone_area(z),
            }
        )
        type_counts[z.zone_type] = type_counts.get(z.zone_type, 0) + 1

    # OSM context from boundary properties (stored as _osm_context)
    # Summarize raw arrays into frontend-friendly structure
    boundary_props = boundary.properties or {}
    raw_osm = boundary_props.get("_osm_context", {})

    osm_summary: dict = {}
    raw_buildings = raw_osm.get("buildings", [])
    if raw_buildings and isinstance(raw_buildings, list):
        heights = [b.get("height_m") for b in raw_buildings if b.get("height_m")]
        by_type: dict[str, int] = {}
        for b in raw_buildings:
            bt = b.get("building_type", "unknown")
            by_type[bt] = by_type.get(bt, 0) + 1
        osm_summary["buildings"] = {
            "count": len(raw_buildings),
            "avg_height": round(sum(heights) / len(heights), 1) if heights else None,
            "by_type": by_type,
        }

    raw_roads = raw_osm.get("roads", [])
    if raw_roads and isinstance(raw_roads, list):
        named = list({r.get("name") for r in raw_roads if r.get("name")})
        by_road_type: dict[str, int] = {}
        for r in raw_roads:
            rt = r.get("road_type", "unknown")
            by_road_type[rt] = by_road_type.get(rt, 0) + 1
        osm_summary["roads"] = {
            "count": len(raw_roads),
            "named_roads": sorted(named),
            "by_type": by_road_type,
        }

    return {
        "boundary_zone_id": str(boundary.id),
        "contained_zones": zone_details,
        "zone_summary": type_counts,
        "total_contained": len(contained_zones),
        "osm_context": osm_summary,
    }


# =============================================================================
# Batch Generate All
# =============================================================================


@router.post("/projects/{project_id}/generate-all")
async def generate_all(
    project_id: uuid.UUID,
    boundary_zone_id: Optional[uuid.UUID] = Query(
        None, description="Scope generation to zones within this site boundary"
    ),
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Batch-generate buildings + queue AI 3D model generation for building/residential zones.

    When boundary_zone_id is provided, only zones within that boundary are processed
    and the AI prompt is enriched with site context (sibling zones + OSM data).
    """
    # Verify project & permissions
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if project.owner_id != user.id and not is_admin_or_above(user):
        share_result = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == project_id,
                ProjectShare.user_id == user.id,
                ProjectShare.permission == "editor",
            )
        )
        if not share_result.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Not authorized")

    # Build zone list - scoped to boundary if provided
    site_context: dict | None = None

    if boundary_zone_id:
        # Validate boundary zone
        boundary_result = await db.execute(select(SiteZone).where(SiteZone.id == boundary_zone_id))
        boundary_zone = boundary_result.scalar_one_or_none()
        if not boundary_zone:
            raise HTTPException(status_code=404, detail="Boundary zone not found")
        if boundary_zone.zone_type != "site_boundary":
            raise HTTPException(status_code=400, detail="Specified zone is not a site_boundary")
        if (
            not getattr(boundary_zone, "is_active_boundary", True)
            and (boundary_zone.properties or {}).get("site_boundary_role") != "additional"
        ):
            raise HTTPException(status_code=409, detail="Specified zone is not the active site boundary")
        if boundary_zone.project_id != project_id:
            raise HTTPException(status_code=400, detail="Boundary zone does not belong to this project")

        # Fetch only zones within the boundary
        zones_result = await db.execute(
            select(SiteZone).where(
                SiteZone.project_id == project_id,
                SiteZone.id != boundary_zone_id,
                ST_CoveredBy(SiteZone.geometry, boundary_zone.geometry),
            )
        )
        all_zones = zones_result.scalars().all()

        # Build enriched site context
        site_context = _build_site_context(boundary_zone, all_zones)
    else:
        # Fetch all zones for this project (original behavior)
        zones_result = await db.execute(select(SiteZone).where(SiteZone.project_id == project_id))
        all_zones = zones_result.scalars().all()

    buildings_created = 0
    generations_queued = 0
    queued_buildings = []
    total_zones = len(all_zones)
    failed_zones = []

    # The 45s stagger exists to dodge Meshy's concurrent-task 400s — but a
    # probable cache hit makes no Meshy call, so it neither waits nor
    # advances the stagger. Advisory only; the worker re-checks the cache
    # authoritatively.
    stagger_index = 0

    async def _generation_countdown(bld, cacheable: bool) -> int:
        nonlocal stagger_index
        if cacheable:
            from app.core.config import get_settings as _get_settings
            from app.services.archetype_model_cache import (
                has_completed_entry,
                normalize_cache_key,
            )

            if _get_settings().archetype_cache_enabled:
                key = normalize_cache_key(bld.specifications)
                # generate-all enqueues with the queue helper's default engine.
                if key is not None and await has_completed_entry(db, key[0], key[1], "meshy"):
                    return 0
        delay = stagger_index * 45
        stagger_index += 1
        return delay

    for zone in all_zones:
        if zone.zone_type not in ("building", "residential", "development_area"):
            continue
        if community_3d_kind_for_source(zone.zone_type, zone.properties) != "building":
            continue
        # AI-planner framework bands ("≤6 storeys", "≤27+ storeys") share
        # zone_type development_area but are height-reference OVERLAYS, not
        # buildable content — generating slabs for them wastes Meshy credits
        # and litters the scene (the render pipeline drops them the same way).
        if (zone.properties or {}).get("_plan_role") == "framework_height":
            continue

        try:
            zone_props = zone.properties or {}
            ref_images = zone_props.get("reference_images") or []
            if isinstance(ref_images, list):
                ref_images = [
                    img
                    for img in ref_images
                    if isinstance(img, str) and img.lower().startswith(("http://", "https://"))
                ]
            else:
                ref_images = []

            # If zone already has linked buildings, queue generation for all valid IDs.
            existing_ids = _normalize_building_ids(zone.building_ids)
            if existing_ids:
                for bid in existing_ids:
                    existing = await db.execute(select(Building).where(Building.id == bid))
                    building = existing.scalar_one_or_none()
                    if not building:
                        continue
                    if building.generation_status == "generating":
                        continue

                    prompt = compose_zone_prompt(zone, all_zones, site_context=site_context)
                    building.generation_status = "generating"
                    building.generation_prompt = prompt
                    await db.flush()

                    try:
                        countdown = await _generation_countdown(building, cacheable=not ref_images)
                        if ref_images:
                            await queue_ai_generation_task(
                                db,
                                building,
                                prompt,
                                mode="image",
                                image_url=ref_images[0],
                                countdown=countdown,
                            )
                        else:
                            await queue_ai_generation_task(db, building, prompt, countdown=countdown)
                        generations_queued += 1
                        queued_buildings.append(
                            {
                                "id": str(building.id),
                                "name": building.name or "Building",
                            }
                        )
                    except Exception as e:
                        logger.warning(
                            "Failed to queue generation for building %s: %s",
                            building.id,
                            e,
                        )
                continue
            elif zone.building_ids:
                logger.warning(
                    "Zone %s had invalid building_ids payload; regenerating from zone geometry",
                    zone.id,
                )
                zone.building_id = None
                zone.building_ids = []
                await db.flush()

            # Determine unit count for this zone
            unit_count = _resolve_unit_count(zone)

            if unit_count <= 1:
                # Single building
                building = Building(
                    project_id=zone.project_id,
                    name=zone.name or "Building from Zone",
                    footprint=zone.geometry,
                    height_meters=_safe_optional_float(zone_props.get("height")),
                    floor_count=_safe_optional_int(zone_props.get("floors")),
                    roof_type=zone_props.get("roof_style"),
                    specifications=_base_building_specifications(zone_props),
                )
                db.add(building)
                await db.flush()
                await db.refresh(building)

                zone.building_id = building.id
                zone.building_ids = [str(building.id)]
                await db.flush()
                buildings_created += 1
            else:
                # Multi-unit: generate AI-powered layout
                try:
                    layout = await _generate_layout_for_zone(zone, unit_count, all_zones)
                except Exception as layout_err:
                    logger.warning(
                        "Layout gen failed for zone %s in batch, falling back to grid: %s",
                        zone.id,
                        layout_err,
                    )
                    grid_positions = compute_unit_positions(zone.geometry, unit_count)
                    all_building_ids_fb: list[str] = []
                    first_building_fb = None

                    for i, (cx, cy, cell_w, cell_h) in enumerate(grid_positions):
                        footprint_wkt = _make_footprint_polygon(cx, cy, cell_w, cell_h)
                        b = Building(
                            project_id=zone.project_id,
                            name=f"{zone.name or 'Unit'} #{i + 1}",
                            footprint=WKTElement(footprint_wkt, srid=4326),
                            height_meters=_safe_optional_float(zone_props.get("height")),
                            floor_count=_safe_optional_int(zone_props.get("floors")),
                            roof_type=zone_props.get("roof_style"),
                            specifications=_base_building_specifications(zone_props),
                        )
                        db.add(b)
                        await db.flush()
                        await db.refresh(b)
                        all_building_ids_fb.append(str(b.id))
                        if i == 0:
                            first_building_fb = b

                    if not first_building_fb:
                        raise ValueError("Fallback layout produced no buildings")

                    zone.building_id = first_building_fb.id
                    zone.building_ids = all_building_ids_fb
                    await db.flush()
                    buildings_created += len(all_building_ids_fb)

                    building = first_building_fb
                    prompt = compose_zone_prompt(zone, all_zones, site_context=site_context)
                    building.generation_status = "generating"
                    building.generation_prompt = prompt
                    await db.flush()

                    try:
                        countdown = await _generation_countdown(building, cacheable=not ref_images)
                        if ref_images:
                            await queue_ai_generation_task(
                                db,
                                building,
                                prompt,
                                mode="image",
                                image_url=ref_images[0],
                                countdown=countdown,
                            )
                        else:
                            await queue_ai_generation_task(db, building, prompt, countdown=countdown)
                        generations_queued += 1
                        queued_buildings.append(
                            {
                                "id": str(building.id),
                                "name": building.name or "Building",
                            }
                        )
                    except Exception as e:
                        logger.warning(
                            "Failed to queue generation for building %s: %s",
                            building.id,
                            e,
                        )
                    continue

                # Use AI layout to create buildings
                shape = to_shape(zone.geometry)
                centroid = shape.centroid
                center_lat = centroid.y
                all_building_ids: list[str] = []
                first_building = None

                for i, lb in enumerate(layout.buildings):
                    abs_cx = centroid.x + lb.center_x
                    abs_cy = centroid.y + lb.center_y
                    footprint_wkt = _make_rotated_footprint(
                        abs_cx,
                        abs_cy,
                        lb.width_m / 2,
                        lb.depth_m / 2,
                        lb.rotation_deg,
                        center_lat,
                    )

                    b = Building(
                        project_id=zone.project_id,
                        name=f"{zone.name or 'Unit'} #{i + 1}",
                        footprint=WKTElement(footprint_wkt, srid=4326),
                        height_meters=(
                            lb.height_m if lb.height_m is not None else _safe_optional_float(zone_props.get("height"))
                        ),
                        floor_count=(
                            lb.floors if lb.floors is not None else _safe_optional_int(zone_props.get("floors"))
                        ),
                        roof_type=zone_props.get("roof_style"),
                        rotation_degrees=lb.rotation_deg,
                        specifications={
                            **_base_building_specifications(zone_props),
                            "building_type": lb.building_type,
                            "width_m": lb.width_m,
                            "depth_m": lb.depth_m,
                        },
                    )
                    db.add(b)
                    await db.flush()
                    await db.refresh(b)
                    all_building_ids.append(str(b.id))
                    if i == 0:
                        first_building = b

                if not first_building:
                    raise ValueError("Layout generation produced no valid buildings")

                updated_props = dict(zone_props)
                updated_props["_layout_strategy"] = layout.layout_strategy
                updated_props["_layout_reasoning"] = layout.reasoning
                updated_props["_layout_roads"] = [r.model_dump() for r in layout.roads]
                updated_props["_layout_green_spaces"] = [g.model_dump() for g in layout.green_spaces]
                if layout.density_achieved:
                    updated_props["_layout_density"] = layout.density_achieved
                zone.properties = updated_props

                zone.building_id = first_building.id
                zone.building_ids = all_building_ids
                await db.flush()
                buildings_created += len(layout.buildings)
                building = first_building

            # Compose prompt and queue generation (single building for this zone)
            prompt = compose_zone_prompt(zone, all_zones, site_context=site_context)
            building.generation_status = "generating"
            building.generation_prompt = prompt
            await db.flush()
            try:
                countdown = await _generation_countdown(building, cacheable=not ref_images)
                if ref_images:
                    await queue_ai_generation_task(
                        db,
                        building,
                        prompt,
                        mode="image",
                        image_url=ref_images[0],
                        countdown=countdown,
                    )
                else:
                    await queue_ai_generation_task(db, building, prompt, countdown=countdown)
                generations_queued += 1
                queued_buildings.append({"id": str(building.id), "name": building.name or "Building"})
            except Exception as e:
                logger.warning("Failed to queue generation for building %s: %s", building.id, e)

        except Exception as zone_err:
            logger.exception("Batch generation failed for zone %s: %s", zone.id, zone_err)
            failed_zones.append(
                {
                    "zone_id": str(zone.id),
                    "zone_name": zone.name,
                    "error": str(zone_err),
                }
            )
            continue

    return {
        "total_zones": total_zones,
        "buildings_created": buildings_created,
        "generations_queued": generations_queued,
        "queued_buildings": queued_buildings,
        "failed_zones": failed_zones,
    }


# =============================================================================
# Save Layout (persist edited layout without creating buildings)
# =============================================================================


class SaveLayoutRequest(BaseModel):
    """Request to save an edited layout to zone properties."""

    layout: SiteLayoutResponse


@router.put("/{zone_id}/save-layout")
async def save_layout(
    zone_id: uuid.UUID,
    body: SaveLayoutRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_auth),
):
    """Save an edited layout to zone properties AND sync building records."""
    result = await db.execute(select(SiteZone).where(SiteZone.id == zone_id))
    zone = result.scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")

    await _ensure_project_access(db, zone.project_id, current_user, write=True)
    await lock_residual_landscape_project(db, zone.project_id)
    await db.refresh(zone)

    # 1. Save layout to zone properties
    props = zone.properties or {}
    props["_saved_layout"] = body.layout.model_dump()
    zone.properties = props
    flag_modified(zone, "properties")
    if mark_community_3d_stale(
        zone,
        reason="Saved building layout changed; rebuild Community 3D before Direct rendering.",
    ):
        flag_modified(zone, "properties")

    # 2. Sync building records with layout blocks
    shape = to_shape(zone.geometry)
    centroid = shape.centroid
    center_lat = centroid.y

    bid_list = _normalize_building_ids(zone.building_ids)
    layout_buildings = body.layout.buildings
    buildings_updated = 0
    buildings_created = 0
    buildings_deleted = 0

    # Update existing buildings that still have a corresponding layout block
    for i, bid in enumerate(bid_list):
        if i >= len(layout_buildings):
            # Extra building record with no layout block - delete it
            bld_result = await db.execute(select(Building).where(Building.id == bid))
            building = bld_result.scalar_one_or_none()
            if building:
                await db.delete(building)
                buildings_deleted += 1
            continue

        lb = layout_buildings[i]
        bld_result = await db.execute(select(Building).where(Building.id == bid))
        building = bld_result.scalar_one_or_none()
        if not building:
            continue

        # Update footprint geometry
        abs_cx = centroid.x + lb.center_x
        abs_cy = centroid.y + lb.center_y
        footprint_wkt = _make_rotated_footprint(
            abs_cx, abs_cy, lb.width_m / 2, lb.depth_m / 2, lb.rotation_deg, center_lat
        )
        building.footprint = WKTElement(footprint_wkt, srid=4326)

        # Update building metadata from block editor (always sync all fields)
        building.name = lb.name or building.name
        building.height_meters = lb.height_m or building.height_meters
        building.floor_count = lb.floors or building.floor_count
        building.rotation_degrees = lb.rotation_deg
        building.generation_prompt = lb.description or props.get("description_text") or building.generation_prompt or ""
        specs = building.specifications or {}
        specs.update(
            _base_building_specifications(
                props, lb.description or props.get("description_text") or specs.get("description_text")
            )
        )
        specs["style"] = lb.style or specs.get("style")
        specs["building_type"] = lb.building_type
        specs["width_m"] = lb.width_m
        specs["depth_m"] = lb.depth_m
        building.specifications = _compact_spec_values(specs)
        flag_modified(building, "specifications")

        buildings_updated += 1

    # Create new buildings for layout blocks beyond existing building_ids
    new_bid_list = [str(bid) for i, bid in enumerate(bid_list) if i < len(layout_buildings)]
    for i in range(len(bid_list), len(layout_buildings)):
        lb = layout_buildings[i]
        abs_cx = centroid.x + lb.center_x
        abs_cy = centroid.y + lb.center_y
        footprint_wkt = _make_rotated_footprint(
            abs_cx, abs_cy, lb.width_m / 2, lb.depth_m / 2, lb.rotation_deg, center_lat
        )

        building = Building(
            project_id=zone.project_id,
            name=lb.name or f"{zone.name or 'Unit'} #{i + 1}",
            footprint=WKTElement(footprint_wkt, srid=4326),
            height_meters=lb.height_m if lb.height_m is not None else _safe_optional_float(props.get("height")),
            floor_count=lb.floors if lb.floors is not None else _safe_optional_int(props.get("floors")),
            roof_type=props.get("roof_style"),
            rotation_degrees=lb.rotation_deg,
            generation_prompt=lb.description or props.get("description_text") or "",
            specifications={
                **_base_building_specifications(props, lb.description or props.get("description_text")),
                "building_type": lb.building_type,
                "style": lb.style,
                "width_m": lb.width_m,
                "depth_m": lb.depth_m,
            },
        )
        db.add(building)
        await db.flush()
        await db.refresh(building)
        new_bid_list.append(str(building.id))
        buildings_created += 1

    # Update zone building_ids to match the current layout
    zone.building_ids = new_bid_list
    if new_bid_list:
        zone.building_id = uuid.UUID(new_bid_list[0])
    flag_modified(zone, "building_ids")

    await db.commit()

    return {
        "status": "saved",
        "zone_id": str(zone_id),
        "buildings_updated": buildings_updated,
        "buildings_created": buildings_created,
        "buildings_deleted": buildings_deleted,
    }


# ── Site-wide massing generation ─────────────────────────────────────────


@router.post(
    "/projects/{project_id}/generate-site-massing",
    response_model=SiteMassingResponse,
    summary="Generate holistic site massing options for all zones",
)
async def generate_site_massing(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_auth),
):
    """Generate 3 whole-site massing configurations varying heights,
    arrangement, density, and park/plaza design across ALL zones."""

    # Verify project access
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.owner_id != current_user.id:
        share = await db.execute(
            select(ProjectShare).where(
                ProjectShare.project_id == project_id,
                ProjectShare.user_id == current_user.id,
            )
        )
        if not share.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Access denied")

    # Load all zones for this project
    result = await db.execute(select(SiteZone).where(SiteZone.project_id == project_id))
    zones_db = result.scalars().all()
    if not zones_db:
        raise HTTPException(status_code=400, detail="No zones defined for this project")

    # Build zone dicts with geometry + properties
    zones_for_planner: list[dict] = []
    for z in zones_db:
        shape = to_shape(z.geometry) if z.geometry else None
        if not shape or not isinstance(shape, Polygon):
            logger.warning(
                "Zone %s has no valid Polygon geometry (type=%s), skipping",
                z.id,
                type(shape).__name__ if shape else "None",
            )
            continue
        coords = list(shape.exterior.coords)
        zones_for_planner.append(
            {
                "id": str(z.id),
                "zone_type": z.zone_type or "building",
                "name": z.name or "",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[c[0], c[1]] for c in coords]],
                },
                "properties": z.properties or {},
            }
        )

    if not zones_for_planner:
        raise HTTPException(status_code=400, detail="No zones with valid geometry")

    # Check at least one non-infrastructure zone exists for building placement
    NON_BUILDING_TYPES = {"road", "green_space", "park", "water", "site_boundary"}
    building_zones = [z for z in zones_for_planner if z["zone_type"] not in NON_BUILDING_TYPES]
    if not building_zones:
        raise HTTPException(
            status_code=400,
            detail="At least one building/residential zone is required for massing generation",
        )

    try:
        planner = LayoutPlanner()
        response = await planner.generate_site_massing_options(
            zones=zones_for_planner,
            project_id=str(project_id),
            count=3,
        )
        return response
    except Exception as e:
        logger.error("Site massing generation failed for project %s: %s", project_id, e, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Massing generation failed: {str(e)[:200]}",
        )


# =============================================================================
# Zone History / Version Control Endpoints
# =============================================================================


@router.post("/projects/{project_id}/restore-snapshot", response_model=ZoneSnapshotRestoreResponse)
async def restore_working_snapshot(
    project_id: uuid.UUID,
    body: ZoneSnapshotRestoreRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_auth),
):
    """Silently restore or delete a zone working snapshot for client-side undo/redo."""
    await _ensure_project_access(db, project_id, user, write=True)
    await lock_residual_landscape_project(db, project_id)

    if body.snapshot is None:
        zone_result = await db.execute(select(SiteZone).where(SiteZone.id == body.zone_id))
        zone = zone_result.scalar_one_or_none()
        if zone:
            if zone.project_id != project_id:
                raise HTTPException(status_code=403, detail="Not authorized to restore this zone")
            if zone.zone_type != "site_boundary":
                await _invalidate_residual_landscape(
                    db,
                    project_id,
                    changed_zone_id=zone.id,
                    reason="Zone removed by undo/redo; rebuild Community 3D landscaping.",
                )
            await db.delete(zone)
            await db.flush()
        return {
            "zone_id": body.zone_id,
            "deleted": True,
            "zone": None,
        }

    zone = await _restore_zone_snapshot(
        db,
        body.snapshot,
        project_id=project_id,
        expected_zone_id=body.zone_id,
    )
    return {
        "zone_id": zone.id,
        "deleted": False,
        "zone": _zone_to_response(zone),
    }


@router.get("/projects/{project_id}/history", response_model=ZoneHistoryListResponse)
async def list_project_history(
    project_id: uuid.UUID,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    zone_id: Optional[uuid.UUID] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_auth),
):
    """List zone change history for a project, newest first. Optionally filter by zone_id."""
    await _ensure_project_access(db, project_id, user)

    query = select(ZoneHistory).where(ZoneHistory.project_id == project_id)
    count_query = select(sa_func.count()).select_from(ZoneHistory).where(ZoneHistory.project_id == project_id)

    if zone_id is not None:
        query = query.where(ZoneHistory.zone_id == zone_id)
        count_query = count_query.where(ZoneHistory.zone_id == zone_id)

    total_result = await db.execute(count_query)
    total = total_result.scalar() or 0

    query = query.order_by(desc(ZoneHistory.created_at)).offset(offset).limit(limit)
    result = await db.execute(query)
    entries = result.scalars().all()

    return {
        "items": entries,
        "total": total,
        "has_more": (offset + limit) < total,
    }


@router.get("/history/{history_id}", response_model=ZoneHistoryResponse)
async def get_history_entry(
    history_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_auth),
):
    """Get a specific history entry by ID."""
    result = await db.execute(select(ZoneHistory).where(ZoneHistory.id == history_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="History entry not found")
    await _ensure_project_access(db, entry.project_id, user)
    return entry


@router.post("/history/{history_id}/revert", response_model=SiteZoneResponse)
async def revert_to_version(
    history_id: uuid.UUID,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Restore a zone to the state represented by a history entry.

    Restores behave like checking out an older working state. They intentionally
    do not create another history row; the next user edit records the new branch.
    """
    result = await db.execute(select(ZoneHistory).where(ZoneHistory.id == history_id))
    entry = result.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=404, detail="History entry not found")
    await _ensure_project_access(db, entry.project_id, user, write=True)
    await lock_residual_landscape_project(db, entry.project_id)

    if entry.action == "create":
        zone_result = await db.execute(select(SiteZone).where(SiteZone.id == entry.zone_id))
        zone = zone_result.scalar_one_or_none()
        if not zone:
            raise HTTPException(status_code=404, detail="Zone no longer exists")

        response = _zone_to_response(zone)
        if zone.zone_type != "site_boundary":
            await _invalidate_residual_landscape(
                db,
                entry.project_id,
                changed_zone_id=zone.id,
                reason="Zone removed by history revert; rebuild Community 3D landscaping.",
            )
        await db.delete(zone)
        return response

    # For updates, revert to the BEFORE state; for deletes, restore the zone
    if entry.action == "update" and entry.previous_snapshot:
        snapshot = entry.previous_snapshot
    elif entry.action == "update":
        # No previous_snapshot stored â€” find the prior entry for this zone
        prev_result = await db.execute(
            select(ZoneHistory)
            .where(ZoneHistory.zone_id == entry.zone_id)
            .where(ZoneHistory.created_at < entry.created_at)
            .order_by(desc(ZoneHistory.created_at))
            .limit(1)
        )
        prev_entry = prev_result.scalar_one_or_none()
        snapshot = prev_entry.snapshot if prev_entry else entry.snapshot
    else:
        snapshot = entry.snapshot
    zone = await _restore_zone_snapshot(
        db,
        snapshot,
        project_id=entry.project_id,
        expected_zone_id=entry.zone_id,
    )

    return _zone_to_response(zone)
