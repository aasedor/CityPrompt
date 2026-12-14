"""Deterministic, advisory plan review with explicit evidence and uncertainty.

This reads saved design geometry. It neither calls a model nor changes the plan.
Metrics reuse the existing DerivedMetric contract, without its parameter-mode
housing assumptions or a site-wide conformance verdict for parcel regulations.
"""

from __future__ import annotations

import hashlib
import html
import json
import math
from typing import Any

from geoalchemy2.shape import to_shape
from shapely.geometry import mapping, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from app.services.plan_metrics import DerivedMetric
from app.services.saved_site_assessment import matching_assessment
from app.services.studio_design import studio_floor_area
from app.services.model_contract import (
    catalogue_building_quantities,
    catalogue_dwellings,
    catalogue_planning_quantities,
    native_model_facts,
    uses_placement_plot,
)
from app.services.lego_assembly import DETACHED_ARCHETYPE_IDS, catalog_parent_archetype_id
from app.services.residual_landscape import community_3d_source_hash
from app.services.policy_intelligence.retrieval import (
    ChunkRecord,
    build_query_terms,
    rank_chunks,
)
from app.services.site_engine import local_metric_transformer, project_geometry


def digest(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()


def geometry_json(value: Any) -> dict | None:
    if value is None:
        return None
    try:
        geom = (
            value if isinstance(value, BaseGeometry) else (shape(value) if isinstance(value, dict) else to_shape(value))
        )
        return json.loads(json.dumps(mapping(geom)))
    except (TypeError, ValueError, AssertionError):
        return None


def positive(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        number = float(value)
        return number if math.isfinite(number) and number > 0 else None
    except (TypeError, ValueError):
        return None


def reference_attributes(layer: Any, extent: BaseGeometry | None) -> list[dict]:
    """Bounded examples at the actual site; layer display state is irrelevant."""
    if extent is None:
        return []
    examples = []
    for feature in (layer.feature_collection or {}).get("features", []):
        try:
            geom = shape(feature.get("geometry"))
            if geom.is_empty or not geom.is_valid or not geom.intersects(extent):
                continue
        except (AttributeError, TypeError, ValueError):
            continue
        attributes = {str(key): str(value)[:300] for key, value in list((feature.get("properties") or {}).items())[:16]}
        examples.append(
            {
                "feature_id": str(feature.get("id", len(examples) + 1)),
                "attributes": attributes,
            }
        )
        if len(examples) == 6:
            break
    return examples


def build_snapshot(
    project: Any,
    zones: list[Any],
    buildings: list[Any],
    references: list[Any],
    zone_ids: list[str] | None,
) -> dict:
    """Save geometry and evidence identities. Visibility and UI colour are not plan revisions."""
    zone_records = []
    display_names: dict[str, str] = {}
    for zone in zones:
        props = dict(zone.properties or {})
        # Visibility is presentation state; a hidden reference remains evidence.
        for key in ("visible", "is_visible", "hidden", "_visible", "_hidden"):
            props.pop(key, None)
        generic_name = zone.zone_type.replace("_", " ")
        saved_name = zone.name or generic_name
        if not (zone.name or "").strip():
            catalogue_label = props.get("development_archetype_label")
            display_name = catalogue_label.strip() if isinstance(catalogue_label, str) else ""
            display_name = display_name or generic_name
            if display_name != saved_name:
                display_names[str(zone.id)] = display_name
        zone_records.append(
            {
                "id": str(zone.id),
                "name": saved_name,
                "zone_type": zone.zone_type,
                "geometry": geometry_json(zone.geometry),
                "properties": props,
                "active_boundary": bool(zone.is_active_boundary),
                "building_id": str(zone.building_id) if zone.building_id else None,
                "building_ids": sorted(str(value) for value in (zone.building_ids or [])),
            }
        )
    building_records = [
        {
            "id": str(building.id),
            "name": building.name or "Building",
            "geometry": geometry_json(building.footprint),
            "floors": building.floor_count,
            "height_m": float(building.height_meters) if building.height_meters is not None else None,
            "specifications": building.specifications or {},
        }
        for building in buildings
    ]
    project_boundary = geometry_json(project.site_boundary)
    site_snapshot = {"zones": zone_records, "project_boundary": project_boundary}
    boundary = boundary_record(site_snapshot)
    extent = _site_boundary_shape(site_snapshot)
    if extent is None:
        shapes = [
            _shape(record)
            for record in zone_records
            if record["zone_type"] != "site_boundary" and (zone_ids is None or record["id"] in zone_ids)
        ]
        shapes = [geom for geom in shapes if geom is not None]
        extent = unary_union(shapes) if shapes else None
    reference_records = [
        {
            "id": str(layer.id),
            "name": layer.name,
            "kind": layer.kind,
            "source_url": layer.source_url,
            "source_filename": layer.source_filename,
            "source_crs": layer.source_crs,
            "feature_count": layer.feature_count,
            "data_version": digest(layer.feature_collection),
            "content_hash": getattr(layer, "content_hash", None),
            "site_attribute_examples": reference_attributes(layer, extent),
            "proposed_geometries": (
                [feature.get("geometry") for feature in (layer.feature_collection or {}).get("features", [])]
                if (layer.feature_collection or {}).get("_citypromptStudy", {}).get("schema") == 1
                and (layer.feature_collection or {}).get("_citypromptStudy", {}).get("condition") == "proposed"
                else []
            ),
        }
        for layer in references
    ]
    return {
        "project_name": project.name,
        "site_assessment": (
            (matching_assessment(getattr(project, "metadata_", None), boundary["id"], _shape(boundary)) or {}).get(
                "assessment"
            )
            if boundary
            else None
        ),
        "description": project.description or "",
        "scene_details": (getattr(project, "metadata_", None) or {}).get(
            "scene_details", {"benches": [], "trees": [], "props": [], "surfaces": []}
        ),
        "project_boundary": project_boundary,
        "scope_zone_ids": sorted(set(zone_ids)) if zone_ids is not None else None,
        "zone_display_names": display_names,
        "zones": sorted(zone_records, key=lambda item: item["id"]),
        "buildings": sorted(building_records, key=lambda item: item["id"]),
        "references": sorted(reference_records, key=lambda item: item["id"]),
    }


def boundary_record(snapshot: dict) -> dict | None:
    boundaries = [z for z in snapshot["zones"] if z["zone_type"] == "site_boundary"]
    active = [z for z in boundaries if z["active_boundary"]]
    if len(active) == 1:
        return active[0]
    additional = [z for z in boundaries if (z.get("properties") or {}).get("site_boundary_role") == "additional"]
    if not active and additional:
        return additional[0]
    if len(boundaries) == 1:
        return boundaries[0]
    if not boundaries and snapshot.get("project_boundary"):
        return {
            "id": "project-boundary",
            "geometry": snapshot["project_boundary"],
            "name": "Project boundary",
        }
    return None


def _site_boundary_records(snapshot: dict) -> list[dict]:
    first = boundary_record(snapshot)
    if first is None:
        return []
    return [
        first,
        *(
            zone
            for zone in snapshot["zones"]
            if zone["zone_type"] == "site_boundary"
            and zone["id"] != first["id"]
            and (zone.get("properties") or {}).get("site_boundary_role") == "additional"
        ),
    ]


def _site_boundary_shape(snapshot: dict) -> BaseGeometry | None:
    parcels = [geom for zone in _site_boundary_records(snapshot) if (geom := _shape(zone)) is not None]
    return unary_union(parcels) if parcels else None


def _shape(record: dict) -> BaseGeometry | None:
    try:
        geom = shape(record["geometry"])
        if geom.is_valid and not geom.is_empty and geom.geom_type in {"Polygon", "MultiPolygon"}:
            return geom
    except (TypeError, ValueError, KeyError, AttributeError):
        pass
    return None


def scoped_zones(snapshot: dict) -> list[dict]:
    selected = snapshot.get("scope_zone_ids")
    display_names = snapshot.get("zone_display_names", {})
    return [
        {**z, "name": display_names[z["id"]]} if z["id"] in display_names else z
        for z in snapshot["zones"]
        if z["zone_type"] != "site_boundary"
        and (selected is None or z["id"] in selected)
        and z["properties"].get("_plan_role") != "framework_height"
        and z["properties"].get("_layer_role") != "reference"
        and not z["properties"].get("is_reference")
    ]


def _map_summary(source) -> dict:
    return {
        **source.model_dump(exclude_none=True),
        "excerpt": "Map-derived student summary (verify against linked plan): " + source.excerpt,
    }


def bind_policy_map_evidence(evidence, snapshot: dict) -> list[dict]:
    """Bind browser map summaries to the saved site; never call them legal text."""
    if evidence is None or len(evidence.boundary_coordinates) < 3:
        return []
    boundary = boundary_record(snapshot)
    saved = _shape(boundary) if boundary else None
    supplied = _shape({"geometry": {"type": "Polygon", "coordinates": [evidence.boundary_coordinates]}})
    if saved is None or supplied is None or not saved.equals(supplied):
        return []
    return [_map_summary(source) for source in evidence.sources]


def _object(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def bind_plan_comparisons(evidence, snapshot: dict) -> list[dict]:
    """Accept advisory browser findings only for the same saved project inputs."""
    if evidence is None or evidence.design_inputs is None:
        return []
    saved_boundary = boundary_record(snapshot)
    supplied_boundary = _shape({"geometry": {"type": "Polygon", "coordinates": [evidence.boundary_coordinates]}})
    saved_shape = _shape(saved_boundary) if saved_boundary else None
    if saved_shape is None or supplied_boundary is None or not saved_shape.equals(supplied_boundary):
        return []
    inputs = evidence.design_inputs
    saved = {zone["id"]: zone for zone in snapshot["zones"]}
    if len(inputs.zones) != len(saved) or {zone.id for zone in inputs.zones} != set(saved):
        return []
    for source in inputs.zones:
        target = saved[source.id]
        geometry = _shape({"geometry": {"type": "Polygon", "coordinates": [source.coordinates]}})
        target_geometry = _shape(target)
        properties = dict(source.properties)
        for key in ("visible", "is_visible", "hidden", "_visible", "_hidden"):
            properties.pop(key, None)
        if (
            geometry is None
            or target_geometry is None
            or not geometry.equals(target_geometry)
            or properties != target["properties"]
        ):
            return []
    references = {layer["id"]: layer for layer in snapshot["references"]}
    if len(inputs.references) != len(references) or {layer.id for layer in inputs.references} != set(references):
        return []
    for layer in inputs.references:
        saved_layer = references[layer.id]
        if layer.content_hash:
            if layer.content_hash != saved_layer.get("content_hash"):
                return []
        elif layer.feature_collection is None or digest(layer.feature_collection) != saved_layer["data_version"]:
            return []
    allowed = {zone["id"] for zone in scoped_zones(snapshot)}
    result = []
    seen = set()
    for finding in evidence.comparisons:
        if not set(finding.location.zone_ids).issubset(allowed) or finding.id in seen:
            return []
        seen.add(finding.id)
        item = finding.model_dump(exclude_none=True)
        if finding.comparison.group == "local_plan":
            item["sources"] = [_map_summary(source) for source in finding.sources]
        item["id"] = "comparison-" + item["id"]
        item["basis"] = "Saved-input-checked browser comparison. " + item["basis"]
        result.append(item)
    return result


def analyze_snapshot(snapshot: dict, policy_sources: list[dict] | None = None) -> dict:
    zones = scoped_zones(snapshot)
    buildings_by_id = {building["id"]: building for building in snapshot["buildings"]}
    detached_zone_ids: set[str] = set()
    detached_building_ids: set[str] = set()
    compiled_detached: dict[str, int] = {}
    compiled_detached_zone_ids: set[str] = set()
    native_quantity_unknown_zone_ids: set[str] = set()
    for zone in zones:
        props = zone["properties"]
        identity = str(props.get("development_selected_variant_id") or props.get("development_archetype_id") or "")
        linked_ids = set(([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"])
        linked = [buildings_by_id[bid] for bid in linked_ids if bid in buildings_by_id]
        recipes = [
            (building, _object(_object(building.get("specifications")).get("legoAssembly"))) for building in linked
        ]
        if catalog_parent_archetype_id(identity) not in DETACHED_ARCHETYPE_IDS and not any(
            _object(recipe.get("fit")).get("placement_mode") == "detached_lots" for _, recipe in recipes
        ):
            continue
        detached_zone_ids.add(zone["id"])
        detached_building_ids.update(linked_ids)
        state = _object(props.get("community_3d"))
        geom = _shape(zone)
        if (
            state.get("state") != "compiled"
            or geom is None
            or state.get("source_hash") != community_3d_source_hash(zone["zone_type"], geom, props)
        ):
            continue
        use = str(props.get("development_type") or "residential")
        if use not in {"residential", "mixed_use"} and not use.startswith("residential_"):
            continue
        for building, recipe in recipes:
            fit = _object(recipe.get("fit"))
            count = fit.get("dwelling_count")
            instances = recipe.get("instances")
            if not isinstance(instances, list) or not all(
                isinstance(item, dict) and isinstance(item.get("segment_id"), str) and item["segment_id"]
                for item in instances
            ):
                continue
            segments = {item["segment_id"] for item in instances}
            # Retain legacy single-house recipes, but never infer one dwelling
            # from one catalogue mesh: a variant can contain a duplex or more.
            # Exact reviewed catalogue programmes are counted separately below.
            if (
                fit.get("assembly_mode") == "fixed_landmark"
                and fit.get("native_scale_locked") is True
                and len(instances) == 1
                and instances[0].get("role") == "assembled"
            ):
                if (
                    identity in DETACHED_ARCHETYPE_IDS
                    and props.get("pick_place_automatic_3d") is not True
                    and not props.get("pick_place_asset")
                ):
                    compiled_detached[building["id"]] = 1
                    compiled_detached_zone_ids.add(zone["id"])
                else:
                    native_quantity_unknown_zone_ids.add(zone["id"])
                continue
            if (
                fit.get("placement_mode") == "detached_lots"
                and isinstance(count, int)
                and not isinstance(count, bool)
                and 1 <= count <= 256
                and None not in segments
                and len(segments) == count
            ):
                compiled_detached[building["id"]] = count
                compiled_detached_zone_ids.add(zone["id"])
    boundary = boundary_record(snapshot)
    boundary_shape = _site_boundary_shape(snapshot)
    parcel_count = len(_site_boundary_records(snapshot))
    site_area_label = f"Combined site area ({parcel_count} parcels)" if parcel_count > 1 else "Site area"
    valid = [(zone, _shape(zone)) for zone in zones]
    geometry = [geom for _, geom in valid if geom is not None]
    findings: list[dict] = []
    metrics: list[dict] = []
    limitations = [
        "Advisory review of saved proposal geometry; recommendations do not restrict drawing or rendering.",
        "No automatic zoning approval, accessibility certification, traffic simulation, or grading is performed.",
        "Dwelling quantities distinguish current compiled detached-house instances from student-recorded estimates; no housing yield is inferred for commercial or industrial buildings.",
    ]

    def finding(
        key: str,
        title: str,
        observation: str,
        recommendation: str,
        *,
        kind: str = "design_suggestion",
        records: list[dict] | None = None,
        basis: str = "Saved proposal geometry",
        uncertainty: str = "",
        sources: list[dict] | None = None,
    ):
        selected = records or []
        findings.append(
            {
                "id": key,
                "kind": kind,
                "title": title,
                "observation": observation,
                "recommendation": recommendation,
                "basis": basis,
                "uncertainty": uncertainty,
                "location": {
                    "label": ", ".join(z["name"] for z in selected) or "Whole proposal",
                    "zone_ids": [z["id"] for z in selected],
                },
                "sources": sources or [],
            }
        )

    def metric(
        key: str,
        label: str,
        value: float | None,
        unit: str,
        derivation: str,
        confidence: float = 1.0,
        upper_value: float | None = None,
    ):
        metrics.append(
            DerivedMetric(
                key=key,
                label=label,
                value=round(value, 2) if value is not None else None,
                unit=unit,
                derivation=derivation,
                inputs=["saved proposal snapshot"],
                confidence=confidence,
                mode="geometry",
            ).model_dump()
        )
        if upper_value is not None:
            metrics[-1]["upper_value"] = round(upper_value, 2)

    assessment = snapshot.get("site_assessment")
    if assessment:
        partial = assessment.get("partial_property_count", 0) > 0
        known = assessment.get("property_count", 0) > assessment.get("missing_value_count", 0)
        full = assessment.get("full_property_assessed_total") if known else None
        value = (assessment.get("area_weighted_estimate") if partial else full) if known else None
        provenance = (
            f"Calgary assessment roll {assessment.get('roll_year')}; retrieved {assessment.get('fetched_at', '')[:10]}."
        )
        assessment_label = "Prorated site estimate" if partial else "Assessed site value"
        if parcel_count > 1:
            assessment_label = ("Prorated estimate" if partial else "Assessed value") + " (primary parcel only)"
            provenance += " The saved assessment covers the primary site boundary only."
        metric("property_assessment_cad", "Whole-property assessed total", full, "CAD", provenance)
        metric(
            "site_assessment_cad",
            assessment_label,
            value,
            "CAD",
            provenance + (" Prorated by intersecting parcel area." if partial else " Whole intersecting properties."),
        )
        finding(
            "site-assessment",
            "Existing property assessment",
            provenance
            + f" {assessment.get('property_count', 0)} properties; {assessment.get('assessed_coverage_pct', 0)}% mapped coverage.",
            "Use this as an approximate existing-site cost context, and explain the assumption in your proposal.",
            basis="Saved City of Calgary property assessment data",
            uncertainty="Assessed value is not a purchase price or a valuation of the proposed design. "
            + (
                "Partial properties are prorated by area, not officially assessed as separate sites. "
                if partial
                else ""
            )
            + (
                "Incomplete coverage or missing assessments can understate the total."
                if not assessment.get("complete") or assessment.get("assessed_coverage_pct", 0) < 100
                else ""
            ),
            kind="source_context",
            sources=[
                {
                    "title": "Calgary property assessments",
                    "url": assessment.get("source_url"),
                    "section": f"Assessment roll {assessment.get('roll_year')}",
                }
            ],
        )

    metric(
        "proposal_zones",
        "Proposal areas",
        len(zones),
        "areas",
        "Count of saved proposal areas in this report's scope; not a building count.",
    )
    if not boundary_shape:
        finding(
            "boundary",
            "Choose a site boundary",
            "There is no single usable active boundary for this report.",
            "Draw or select the site boundary to measure site area and test proposal containment.",
            kind="unresolved_question",
            uncertainty="Site percentages and containment remain unassessed.",
        )
    if not zones:
        finding(
            "empty-plan",
            "Start shaping the proposal",
            "No proposal areas are included in this report.",
            "Draw a building, park, or street, then request a new report.",
            kind="unresolved_question",
        )
    invalid = [zone for zone, geom in valid if geom is None]
    if invalid:
        finding(
            "geometry",
            "Review unreadable geometry",
            f"{len(invalid)} proposal areas could not be measured.",
            "Repair these polygons and request a new report.",
            records=invalid,
            kind="unresolved_question",
        )
    alternatives = {z["properties"].get("_plan_scenario") for z in zones if z["properties"].get("_plan_scenario")}
    if len(alternatives) > 1:
        limitations.append(
            "Multiple saved scenario alternatives are included. Quantities describe this combined scope, not one coordinated proposal."
        )
        finding(
            "alternatives",
            "Review the selected proposal scope",
            "This report includes more than one saved scenario.",
            "Show the alternative you intend to defend and request a report for that proposal.",
            kind="unresolved_question",
        )

    parks = [z for z in zones if z["zone_type"] == "green_space"]
    roads = [z for z in zones if z["zone_type"] == "road"]
    # A development-area polygon may be a parcel holding many buildings. Never
    # multiply the entire parcel by storeys and present it as built floor area.
    building_zones = [z for z in zones if z["zone_type"] in {"building", "residential"}]
    ground_surfaces = [z for z in zones if z["properties"].get("ground_surface_material")]
    development_areas = [
        z for z in zones if z["zone_type"] == "development_area" and not z["properties"].get("ground_surface_material")
    ]
    quantity_zones = building_zones + development_areas
    metric(
        "park_count",
        "Parks and open spaces",
        len(parks),
        "objects",
        "Count of saved green-space objects in the selected report scope.",
    )
    metric(
        "street_count",
        "Streets and paths",
        len(roads),
        "objects",
        "Count of saved road/path objects; intersections and segments may be separate objects.",
    )
    metric(
        "ground_surface_count",
        "Ground finishes",
        len(ground_surfaces),
        "objects",
        "Count of separately drawn ground-finish polygons; these are not buildings or housing allocations.",
    )
    if development_areas:
        limitations.append(
            "Development-area polygons are land allocations. Their area is not counted as building footprint or floor area unless linked building footprints exist."
        )
    if zones and not parks:
        finding(
            "open-space",
            "Explain access to public open space",
            "No park or green-space area is drawn in this proposal.",
            "Add public open space or explain how residents will reach an existing park.",
            uncertainty="Nearby parks and their capacity have not been assessed.",
        )
    if zones and not roads:
        finding(
            "access",
            "Show how people reach the proposal",
            "No street or path area is drawn in this proposal.",
            "Show the connections to surrounding streets and a walking route between homes and shared spaces.",
            uncertainty="Existing streets may already provide access; the absence of a drawn road does not prove missing access.",
        )

    floor_area_contributions: dict[str, tuple[float, str]] = {}
    if geometry or boundary_shape is not None:
        extent = boundary_shape if boundary_shape is not None else unary_union(geometry)
        transformer = local_metric_transformer(extent)
        measured = {z["id"]: project_geometry(geom, transformer) for z, geom in valid if geom is not None}
        boundary_m = project_geometry(boundary_shape, transformer) if boundary_shape is not None else None

        def union_area(records: list[dict]) -> float | None:
            if any(z["id"] not in measured for z in records):
                return None
            shapes = [measured[z["id"]] for z in records if z["id"] in measured]
            if not shapes:
                return 0.0
            combined = unary_union(shapes)
            return combined.intersection(boundary_m).area if boundary_m is not None else combined.area

        metric(
            "site_area_m2",
            site_area_label,
            boundary_m.area if boundary_m is not None else None,
            "m²",
            (
                "Union of the primary and additional site parcels in a local metric coordinate system."
                if parcel_count > 1
                else "Active site boundary measured in a local metric coordinate system."
            ),
        )
        metric(
            "park_area_m2",
            "Drawn park area",
            union_area(parks),
            "m²",
            "Union of drawn green-space polygons, clipped to the site when a boundary is available; overlaps counted once.",
        )
        metric(
            "street_area_m2",
            "Drawn street and path area",
            union_area(roads),
            "m²",
            "Union of road polygons, clipped to the site when a boundary is available; not a road length or accessibility assessment.",
        )
        metric(
            "development_land_m2",
            "Allocated development land",
            union_area(development_areas),
            "m²",
            "Union of development-area polygons; this is land allocation, not building footprint.",
        )
        metric(
            "ground_surface_area_m2",
            "Ground-finish area",
            union_area(ground_surfaces),
            "m²",
            "Union of drawn ground finishes, clipped to the site; overlaps counted once. May overlap parks, streets or building plots and must not be added to them as separate site land.",
        )
        study_shapes = [
            _shape({"geometry": geometry})
            for layer in snapshot.get("references", [])
            for geometry in layer.get("proposed_geometries", [])
        ]
        study_shapes = [project_geometry(geom, transformer) for geom in study_shapes if geom is not None]
        study_union = unary_union(study_shapes)
        metric(
            "proposed_zoning_area_m2",
            "Proposed zoning study area",
            study_union.intersection(boundary_m).area if boundary_m is not None else study_union.area,
            "m²",
            "Union of proposed student zoning polygons, clipped to the site; overlaps counted once. Separate from development allocation and existing statutory zoning. Whole-site reference study, even in a selected-object report.",
        )
        if boundary_m is not None:
            outside = [z for z in zones if z["id"] in measured and measured[z["id"]].difference(boundary_m).area > 1]
            if outside:
                finding(
                    "outside-boundary",
                    "Review development outside the site",
                    f"{len(outside)} proposal areas extend more than 1 m² beyond the active boundary.",
                    "Move or resize the proposal, revise the intended boundary, or explain the off-site work and permissions needed.",
                    records=outside,
                    uncertainty="Boundary precision and ownership have not been independently surveyed.",
                )
        park_access = {
            item["parkZoneId"]: item for item in (snapshot.get("park_access_snapshot") or {}).get("parks", [])
        }
        for park in parks[:20]:
            access = park_access.get(park["id"])
            if access:
                connected = access["status"] == "connected" and bool(access.get("connections"))
                finding(
                    "park-access-" + park["id"],
                    "Review the park's walking connection" if connected else "Resolve the park's walking connection",
                    (
                        "The current 3D plan includes a walking approach to this park."
                        if connected
                        else access.get("reason") or "No supported walking approach is resolved for this park."
                    ),
                    (
                        "Check the entrance, path and sidewalk together in a close 3D view."
                        if connected
                        else "Use Connections to choose an entrance and nearby sidewalk; leave a clear corridor or adjust the layout."
                    ),
                    kind="source_context" if connected else "unresolved_question",
                    records=[park],
                    basis="Client-derived park routes bound to the saved project-zone revisions",
                    uncertainty="Route geometry comes from the 3D planner, not an independent server accessibility or ground assessment. Review grades, gates and existing context in 3D.",
                )
                continue
            if park["id"] not in measured or not roads:
                continue
            distances = [measured[park["id"]].distance(measured[r["id"]]) for r in roads if r["id"] in measured]
            if distances and min(distances) > 3:
                finding(
                    "park-access-" + park["id"],
                    "Check the park's walking connection",
                    f"The nearest drawn street/path is approximately {min(distances):.0f} m from the park edge.",
                    "Draw a connecting path or explain the alternative entrance and route.",
                    records=[park],
                    uncertainty="This is straight-line polygon separation, not a network accessibility test; existing paths are not included.",
                )

        linked_ids = {
            str(bid)
            for z in quantity_zones
            for bid in ([z["building_id"]] if z["building_id"] else []) + z["building_ids"]
        }
        linked = [b for b in snapshot["buildings"] if b["id"] in linked_ids]
        plot_zones = [
            z
            for z in quantity_zones
            if uses_placement_plot(z["properties"])
            or (z["zone_type"] == "building" and z["properties"].get("studio_design"))
        ]
        plot_ids = {z["id"] for z in plot_zones}
        plot_building_ids = {
            str(bid) for z in plot_zones for bid in ([z["building_id"]] if z["building_id"] else []) + z["building_ids"]
        }
        plot_shapes = [measured[z["id"]] for z in plot_zones if z["id"] in measured]
        catalogue_floor_areas = {}
        recorded_plot_areas = set()
        planning_floor_areas = {}
        creator_estimates = {}
        for zone in plot_zones:
            props = zone["properties"]
            if props.get("studio_design"):
                keys = set(([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"])
                if len(keys) == 1 and zone["id"] in measured:
                    key = next(iter(keys))
                    estimate = studio_floor_area(props, buildings_by_id.get(key, {}))
                    if estimate is not None:
                        creator_estimates[key] = estimate
                continue
            if (
                zone["zone_type"] != "building"
                or zone["id"] not in measured
                or props.get("building_geometry_basis") != "placement_plot"
                or props.get("native_home_plot") is True
                or props.get("building_footprint_scale", 1) != 1
            ):
                continue
            linked_keys = set(([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"])
            quantities = catalogue_building_quantities(props) or {}
            recorded_area = positive(props.get("gross_floor_area_m2"))
            floor_area = recorded_area or positive(quantities.get("gross_floor_area_m2"))
            if len(linked_keys) <= 1 and floor_area is not None:
                owner = next(iter(linked_keys), zone["id"])
                if recorded_area:
                    recorded_plot_areas.add(owner)
                    catalogue_floor_areas[owner] = recorded_area
                else:
                    catalogue_floor_areas.setdefault(owner, floor_area)
            elif len(linked_keys) <= 1:
                plan = catalogue_planning_quantities(props) or {}
                area = positive(plan.get("gross_floor_area_m2")) or positive(plan.get("estimated_gross_floor_area_m2"))
                if area is not None:
                    planning_floor_areas[next(iter(linked_keys), zone["id"])] = (area, zone["name"])
        metric(
            "building_placement_plot_m2",
            "Building placement plots",
            unary_union(plot_shapes).area if plot_shapes else 0,
            "m²",
            "Occupied placement/landscape plots for authored models. Includes yards and paving; not building footprint or floor area.",
        )
        # A linked Building replaces its zone's coarse footprint; never count both.
        footprints = [
            {**z, "floors": z["properties"].get("floor_count", z["properties"].get("floors"))}
            for z in building_zones
            if not z["building_id"] and not z["building_ids"]
        ] + linked
        missing_floors = []
        areas = []
        gfa = 0.0
        measured_floor_plates = 0
        for building in footprints:
            if (
                building["id"] in detached_zone_ids
                or building["id"] in detached_building_ids
                or building["id"] in plot_ids
                or building["id"] in plot_building_ids
            ):
                # A catalogue estimate comes from the model record. A saved
                # placement plot supplies neither a footprint nor a floor plate.
                if building["id"] in creator_estimates:
                    area = creator_estimates[building["id"]]
                    gfa += area
                    measured_floor_plates += 1
                    floor_area_contributions[building["id"]] = (area, "Creator estimate from enclosed floor plates")
                    continue
                floor_area = catalogue_floor_areas.get(building["id"])
                if floor_area is None:
                    missing_floors.append(building)
                    estimate = planning_floor_areas.get(building["id"])
                    if estimate:
                        floor_area_contributions[building["id"]] = (estimate[0], "Catalogue estimate")
                else:
                    gfa += floor_area
                    measured_floor_plates += 1
                    label = (
                        "Recorded floor area"
                        if building["id"] in recorded_plot_areas
                        else "Reviewed catalogue floor area"
                    )
                    floor_area_contributions[building["id"]] = (floor_area, label)
                continue
            geom = _shape(building)
            if geom is None:
                missing_floors.append(building)
                continue
            footprint = project_geometry(geom, transformer)
            areas.append(footprint)
            floors = positive(building.get("floors"))
            if floors is None:
                missing_floors.append(building)
            else:
                floor_area = footprint.area * floors
                gfa += floor_area
                measured_floor_plates += 1
                floor_area_contributions[building["id"]] = (floor_area, "Drawn footprint × recorded storeys")
        unresolved_development = any(not z["building_id"] and not z["building_ids"] for z in development_areas)
        has_unknown_buildings = bool(missing_floors or unresolved_development or plot_ids or plot_building_ids)
        metric(
            "building_footprint_m2",
            "Known building footprints (incomplete)" if has_unknown_buildings else "Known building footprints",
            unary_union(areas).area if areas else None if has_unknown_buildings else 0,
            "m²",
            "Union of drawn building footprints and linked footprint records. Catalogue placement plots do not supply building footprints.",
        )
        complete = not missing_floors and not unresolved_development
        estimates = [planning_floor_areas[b["id"]] for b in missing_floors if b["id"] in planning_floor_areas]
        floor_area_basis = (
            "Estimate from recorded floor areas, reviewed catalogue quantities and drawn footprints × recorded storeys, assuming equal drawn floor plates. "
            "Excludes unmeasured plots, unknown floors and unresolved allocations."
        )
        if creator_estimates:
            floor_area_basis += " Creator estimates use enclosed wall dimensions per occupied storey, excluding balconies and roof amenities."
        if estimates and (len(estimates) < len(missing_floors) or unresolved_development):
            floor_area_basis += " The building schedule shows additional concept estimates separately."
        metric(
            "gfa_m2",
            "Floor-area estimate" if complete else "Known floor area (incomplete)",
            gfa if measured_floor_plates or complete else None,
            "m²",
            floor_area_basis,
            0.7,
        )
        if missing_floors or not complete:
            if estimates and len(estimates) == len(missing_floors) and not unresolved_development:
                planning_area = gfa + sum(area for area, _ in estimates)
                basis = "Uses recorded areas and catalogue estimates adjusted for the saved floor plates and storeys. "
                basis += (
                    "Catalogue contributions in m²: "
                    + ", ".join(f"{name} ({area:,.2f})" for area, name in estimates)
                    + "."
                )
                metric("planning_gfa_m2", "Estimated gross floor area", planning_area, "m²", basis, 0.6)
                metric(
                    "planning_gfa_ft2",
                    "Estimated gross floor area (square feet)",
                    planning_area * 10.7639104167,
                    "ft²",
                    "Same concept floor area converted at 10.7639104167 ft² per m².",
                    0.6,
                )
            finding(
                "floor-area-inputs",
                "Complete the building quantities",
                "Some building footprints or storey counts are not resolved, so the floor-area total is incomplete.",
                "Record missing storeys and individual building floor plates before using floor area for a density argument. Rebuilding or enlarging a placement plot does not measure building floor plates.",
                kind="unresolved_question",
                uncertainty="No floor count or housing yield has been guessed.",
            )

    # Basic classroom totals, separate from legacy advisory findings. Resolve
    # each linked building once: a placement zone is not an additional building.
    owners: list[tuple[dict, dict, str]] = []
    linked_by_zone: dict[str, set[str]] = {}
    counted: set[str] = set()
    unresolved_allocations = 0
    for zone in quantity_zones:
        ids = set(([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"])
        linked_by_zone[zone["id"]] = ids
        if ids:
            for bid in sorted(ids):
                if bid in counted:
                    continue
                counted.add(bid)
                owners.append((zone, buildings_by_id.get(bid, {}), bid))
        elif zone["zone_type"] == "development_area":
            unresolved_allocations += 1
            owners.append((zone, {}, zone["id"]))
        else:
            owners.append((zone, {}, zone["id"]))
    objects = sum(
        compiled_detached.get(identity, 1) for z, b, identity in owners if z["zone_type"] != "development_area" or b
    )
    metric(
        "building_count",
        "Buildings (known objects)" if unresolved_allocations else "Buildings",
        objects if objects or not unresolved_allocations else None,
        "objects",
        "Counts distinct building placements and current compiled detached homes. Each imported model counts as one object."
        + (
            f" {unresolved_allocations} development allocations lack building counts." if unresolved_allocations else ""
        ),
    )

    def recorded_count(value):
        number = 0.0 if value == 0 and not isinstance(value, bool) else positive(value)
        return int(number) if number is not None and number.is_integer() else None

    schedule: dict[str, dict] = {}

    def schedule_name(zone, building):
        if len(linked_by_zone[zone["id"]]) > 1 and building.get("name"):
            return building["name"]
        return zone["name"]

    def contribution(zone, building, identity, key, value, basis, upper_value=None):
        if identity not in schedule:
            schedule[identity] = {"id": identity, "name": schedule_name(zone, building)}
        quantity = {"value": round(value, 2), "basis": basis}
        if upper_value is not None:
            quantity["upper_value"] = upper_value
        schedule[identity][key] = quantity

    for zone, building, identity in owners:
        floor_area = floor_area_contributions.get(identity)
        if floor_area:
            contribution(zone, building, identity, "floor_area_m2", *floor_area)

    programme_zones = {zone["id"]: catalogue_building_quantities(zone["properties"]) for zone in quantity_zones}
    for zone in quantity_zones:
        programme = programme_zones[zone["id"]]
        if programme and programme.get("source_title") and programme.get("source_excerpt"):
            finding(
                "catalogue-programme-" + zone["id"],
                programme["source_title"],
                programme["source_excerpt"],
                "",
                kind="source_context",
                records=[zone],
                basis="Exact reviewed model revision and native storeys",
                uncertainty="Concept housing programme, not an approved occupancy or floor-area measurement.",
                sources=[
                    {
                        "title": programme["source_title"],
                        "section": programme["source"],
                        "excerpt": programme["source_excerpt"],
                    }
                ],
            )

    dwelling_count_note = None
    for key, label in [("residential_units", "Residential units"), ("retail_units", "Retail units")]:
        housing = key == "residential_units"
        schedule_key = "dwellings" if housing else key
        total, known, missing = 0, 0, 0
        dwelling_estimates = []
        uncounted = []
        aggregate_zones: set[str] = set()
        for zone, building, identity in owners:
            props = zone["properties"]
            specs = _object(building.get("specifications"))
            programme = programme_zones[zone["id"]]
            use = str(
                props.get("development_type")
                or (programme or {}).get("development_type")
                or ("residential" if zone["zone_type"] == "residential" else "")
            )
            value = recorded_count(specs.get(key))
            basis = "Recorded building count"
            linked = linked_by_zone[zone["id"]]
            # A recorded allocation total belongs to the whole allocation, not
            # to each linked building. Use it once only when it cannot overlap
            # any linked specification or certified detached dwelling count.
            aggregate = recorded_count(
                props.get("unit_count") if housing else props.get("retail_unit_count", props.get("retail_units"))
            )
            housing_use = not use or use == "mixed_use" or use.startswith("residential")
            owns_all_links = {owned for owner_zone, _, owned in owners if owner_zone["id"] == zone["id"]} == linked
            if (
                len(linked) > 1
                and owns_all_links
                and aggregate is not None
                and (not housing or housing_use)
                and all(
                    recorded_count(_object(buildings_by_id.get(bid, {}).get("specifications")).get(key)) is None
                    and (not housing or bid not in compiled_detached)
                    for bid in linked
                )
            ):
                if zone["id"] not in aggregate_zones:
                    total += aggregate
                    known += 1
                    aggregate_zones.add(zone["id"])
                    contribution(zone, {}, zone["id"], schedule_key, aggregate, "Recorded allocation count")
                continue
            if value is None and len(linked) <= 1 and (not housing or housing_use):
                value = aggregate
                basis = (
                    "Recorded allocation count" if zone["zone_type"] == "development_area" else "Recorded drawing count"
                )
            if value is None and not housing and programme and len(linked) <= 1:
                value = recorded_count(programme.get("retail_units"))
                basis = "Catalogue programme"
            if housing and value is None and housing_use:
                value = compiled_detached.get(identity)
                basis = "Current compiled dwellings"
                if value is None and len(linked) <= 1:
                    value = catalogue_dwellings(props)
                    basis = "Catalogue programme"
            relevant = (
                not use
                or use == "mixed_use"
                or (housing and use.startswith("residential"))
                or (not housing and use in {"commercial", "retail", "commercial_retail"})
            )
            if value is not None:
                total += value
                known += 1
                contribution(zone, building, identity, schedule_key, value, basis)
            elif relevant:
                missing += 1
                if housing:
                    plan = (catalogue_planning_quantities(props) or {}) if len(linked) <= 1 else {}
                    bounds = plan.get("estimated_dwellings_range")
                    if bounds is not None:
                        dwelling_estimates.append((bounds, zone["name"]))
                        contribution(zone, building, identity, schedule_key, bounds[0], "Catalogue estimate", bounds[1])
                    else:
                        uncounted.append(schedule_name(zone, building))
        metric(
            key,
            label + (" (known, incomplete)" if missing and known else ""),
            total if known or not missing else None,
            "units",
            (
                "Uses recorded counts, reviewed catalogue programmes and current compiled dwellings. "
                if housing
                else "Uses recorded retail-unit counts and reviewed catalogue programmes. "
            )
            + "Building records take precedence over drawing and allocation counts."
            + (
                f" {missing} applicable buildings or allocations have unknown counts."
                if missing and not housing
                else ""
            ),
            0.8,
        )
        if dwelling_estimates and len(dwelling_estimates) == missing:
            lower = total + sum(bounds[0] for bounds, _ in dwelling_estimates)
            upper = total + sum(bounds[1] for bounds, _ in dwelling_estimates)
            noun = "dwelling" if total == 1 else "dwellings"
            basis = f"Includes {total} recorded or modelled {noun}. " if known else ""
            basis += "Catalogue estimates cover " + ", ".join(
                f"{name} ({low})" if low == high else f"{name} ({low}–{high})"
                for (low, high), name in dwelling_estimates
            )
            basis += ". Counts include self-contained dwellings only. Residence beds are a different measure."
            if any(
                z["properties"].get("building_fit") or z["properties"].get("development_height_override_m")
                for z in quantity_zones
            ):
                basis += " Adjusted yields assume similar dwelling sizes on the edited floors. Verify against a suite layout."
            metric("planning_residential_units", "Estimated residential units", lower, "units", basis, 0.55, upper)
        elif housing and (known or dwelling_estimates) and uncounted:
            subject = uncounted[0] if len(uncounted) == 1 else f"{len(uncounted)} buildings or allocations"
            verb = "needs" if len(uncounted) == 1 else "need"
            dwelling_count_note = f"{subject} {verb} a dwelling count to complete the total."
            if known and dwelling_estimates:
                dwelling_count_note += " The schedule also shows catalogue ranges for some buildings."

    # Always expose missing primary measurements, including an entirely invalid
    # geometry scope; absence of a metric must not look like a measured zero.
    by_key = {row["key"]: row for row in metrics}
    for key, label in [
        ("site_area_m2", site_area_label),
        ("park_area_m2", "Drawn park area"),
        ("street_area_m2", "Drawn street and path area"),
        ("ground_surface_area_m2", "Ground-finish area"),
        ("gfa_m2", "Floor-area estimate"),
    ]:
        if key not in by_key:
            metric(key, label, None, "m²", "Unknown: no usable saved geometry for this measurement.", 0)
    floor_area = next(row for row in metrics if row["key"] == "gfa_m2")
    metric(
        "gfa_ft2",
        floor_area["label"] + " (square feet)",
        floor_area["value"] * 10.7639104167 if floor_area["value"] is not None else None,
        "ft²",
        "Square-foot conversion of the same floor-area estimate (1 m² = 10.7639104167 ft²); the same unknowns and equal-floor-plate assumption apply.",
        0.7,
    )
    _overview_ratios(metric, {row["key"]: row for row in metrics})
    _tallest_building(metric, zones, snapshot["buildings"])
    details = snapshot.get("scene_details")
    for key, label in [
        ("benches", "Placed benches"),
        ("trees", "Placed trees"),
        ("props", "Placed detail objects"),
        ("surfaces", "Detail surfaces"),
    ]:
        items = details.get(key) if isinstance(details, dict) else None
        metric(
            "detail_" + key,
            label,
            len(items) if isinstance(items, list) else None,
            "objects",
            "Whole-project saved scene-detail inventory; not clipped to selected report zones. Detail objects include people/groups and aids as authored objects, not an occupant count. Older snapshots without detail data remain unknown.",
        )

    known_units = 0.0
    units_recorded = False
    catalogue_units = 0
    catalogue_plots = 0
    counted_catalogue_buildings: set[str] = set()
    for zone in zones:
        props = zone["properties"]
        if zone["id"] in compiled_detached_zone_ids:
            continue
        use = props.get("development_type") or ("residential" if zone["zone_type"] == "residential" else None)
        authored = (
            catalogue_dwellings(props) if zone["zone_type"] in {"building", "residential", "development_area"} else None
        )
        if use is None and authored is not None:
            use = "residential"  # Exact housing programme, not a guessed use from plot size.
        if use not in {"residential", "mixed_use"} and not str(use).startswith("residential_"):
            continue
        raw_units = props.get("unit_count")
        units = 0.0 if raw_units == 0 and not isinstance(raw_units, bool) else positive(raw_units)
        if units is not None:
            known_units += units
            units_recorded = True
        else:
            linked = set(([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"])
            if authored is not None and not linked.intersection(counted_catalogue_buildings):
                catalogue_units += authored
                catalogue_plots += 1
                counted_catalogue_buildings.update(linked)
    metric(
        "recorded_units",
        "Other recorded dwelling-unit estimates" if compiled_detached else "Recorded dwelling-unit estimates",
        known_units if units_recorded else None,
        "units",
        "Sum of student-recorded residential/mixed-use zone unit estimates, excluding plots counted by a current detached recipe. Missing values are unknown; no area-to-unit conversion.",
        0.8,
    )

    metric(
        "catalogue_dwellings",
        "Catalogue dwelling estimates (known models)",
        catalogue_units if catalogue_plots else None,
        "dwellings",
        f"Exact revision-locked catalogue housing programmes across {catalogue_plots} placements. Excludes student-entered unit counts and compiled detached recipes to avoid double counting. Models without a reviewed programme remain unknown. Concept estimates, not approved yield or measured floor area.",
        0.8,
    )

    if detached_zone_ids:
        metric(
            "compiled_detached_dwellings",
            "Compiled detached dwellings",
            sum(compiled_detached.values()) if compiled_detached else None,
            "dwellings",
            "Sum of current server-certified detached recipe dwelling counts, deduplicated by linked building. Repeated podium/floor/roof modules represent one dwelling per segment, not additional units.",
            0.95,
        )
        programme_resolved_zone_ids = {
            zone_id
            for zone_id, programme in programme_zones.items()
            if programme and programme.get("dwellings") is not None
        }
        unresolved_zone_ids = detached_zone_ids - compiled_detached_zone_ids - programme_resolved_zone_ids
        pending = len(unresolved_zone_ids)
        pending_zones = [zone for zone in zones if zone["id"] in unresolved_zone_ids]
        automatic_pending = sum(
            zone["properties"].get("pick_place_automatic_3d") is True
            or isinstance(zone["properties"].get("pick_place_asset"), str)
            and bool(zone["properties"]["pick_place_asset"].strip())
            for zone in pending_zones
        )
        native_pending = sum(zone["id"] in native_quantity_unknown_zone_ids for zone in pending_zones)
        unknown_quantities = automatic_pending or native_pending
        legacy_pending = sum(
            zone["id"] not in native_quantity_unknown_zone_ids
            and zone["properties"].get("pick_place_automatic_3d") is not True
            and not zone["properties"].get("pick_place_asset")
            for zone in pending_zones
        )
        metric(
            "detached_plots_pending",
            (
                "Detached plots with unverified dwelling counts"
                if unknown_quantities
                else "Detached plots awaiting current 3D"
            ),
            pending,
            "plots",
            (
                "Housing plot count, separate from certified dwelling counts. 3D visuals do not certify housing quantities; unknown counts remain unknown."
                if unknown_quantities
                else "Housing plot count, separate from dwelling count. Compile or rebuild Community 3D to resolve missing or stale dwelling recipes."
            ),
        )
        finding(
            "detached-housing-quantities",
            "Resolve the detached housing quantities",
            f"{len(detached_zone_ids)} detached housing plots are present; {pending} have unverified dwelling counts. Plot area includes yards and is excluded from known building footprint and floor-area totals.",
            (
                "These catalogue objects update automatically in 3D. A saved visual model does not certify dwelling quantities. Record known dwelling estimates in object settings, or leave unknown counts blank. "
                if automatic_pending
                else (
                    "The saved 3D model does not certify dwelling quantities. Record known dwelling estimates in object settings, or leave unknown counts blank. "
                    if native_pending
                    else (
                        "Build or refresh Community 3D for dwelling counts. "
                        if pending
                        else "Dwelling counts are current. "
                    )
                )
            )
            + (
                "For the remaining legacy plots, Build or refresh Community 3D to resolve their dwelling counts. "
                if unknown_quantities and legacy_pending
                else ""
            )
            + "Record individual measured house floor plates before using these plots for floor-area or density calculations.",
            kind="unresolved_question",
            records=[zone for zone in zones if zone["id"] in detached_zone_ids],
            uncertainty="Concept placement counts are not occupancy, zoning approval, or surveyed floor area. Any uncompiled unit count remains a student estimate.",
        )

    refs = snapshot.get("references", [])
    if refs:
        finding(
            "reference-evidence",
            "Check site reference information",
            f"{len(refs)} reference layers are available independently of proposal geometry.",
            "Use their attributes and source dates to explain the site's existing zoning and constraints.",
            kind="source_context",
            basis="Imported project reference layers",
            sources=[
                {
                    "title": r["name"],
                    "url": r["source_url"],
                    "excerpt": f"{r['feature_count']} dataset features; source {r['source_filename']}; data version {r['data_version'][:12]}. "
                    + (
                        "Intersecting site attribute examples (up to 6 features, 16 fields each): "
                        + json.dumps(r["site_attribute_examples"], ensure_ascii=False)
                        if r.get("site_attribute_examples")
                        else "No intersecting attribute examples were found or site extent is unknown."
                    ),
                }
                for r in refs
            ],
            uncertainty="Imported attributes are evidence to check, not an automatic legal conformance determination.",
        )
    policy_sources = (policy_sources or []) + snapshot.get("map_policy_sources", [])
    if policy_sources:
        finding(
            "city-documents",
            "Read relevant city policy evidence",
            "Available evidence includes stored city-document passages and/or site-matched map summaries. Each source identifies its basis and edition where available.",
            "Explain how the proposal responds to these passages and verify that their geographic scope and current versions apply.",
            kind="source_context",
            sources=policy_sources,
            basis="Stored policy corpus and site-matched browser map summaries; summaries are not verbatim bylaw text",
            uncertainty="A text match is a reading lead. It does not establish that a rule applies to this parcel or that the proposal complies.",
        )
    else:
        finding(
            "city-documents",
            "Add the local policy basis",
            "No applicable saved city-document passages were available for this report.",
            "Identify the current land-use bylaw and local area plan for the site and record relevant provisions in your response.",
            kind="unresolved_question",
            uncertainty="Current zoning permissions and local policy conformity remain unassessed.",
        )
    finding(
        "implementation",
        "Explain the path to implementation",
        "This concept has no verified parcel-by-parcel zoning conformance assessment.",
        "Compare proposed uses, height, density, setbacks, and access with sourced parcel rules. If they conflict, investigate a land-use amendment or other applicable approval with the municipality; record the evidence and remaining steps.",
        kind="unresolved_question",
        basis="Planning implementation reasoning",
        uncertainty="No replacement district is recommended without verified proposal requirements and current municipal rules.",
    )
    if quantity_zones:
        finding(
            "setback-review",
            "Setbacks and parcel coverage",
            "Not checked. The report does not have verified parcel edges and classifications for the proposed building envelopes.",
            "Identify the applicable district and parcel lines, then compare the proposal's yard distances and coverage with that district's rules.",
            kind="unresolved_question",
            basis="Saved concept placement and Calgary Land Use Bylaw 1P2007",
            sources=[
                {
                    "title": "Calgary Land Use Bylaw 1P2007 district rules",
                    "url": "https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html",
                },
                {
                    "title": "Public realm setbacks",
                    "url": "https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=3&div=1",
                    "section": "Part 3, Division 1",
                },
            ],
        )
        finding(
            "parking-review",
            "Parking and loading",
            "Not checked. The report does not have a verified inventory of vehicle, bicycle, accessible and loading stalls.",
            "Confirm the rule for each applicable use and compare the proposed stall schedule with the bylaw.",
            kind="unresolved_question",
            basis="Saved concept placement and Calgary Land Use Bylaw 1P2007",
            sources=[
                {
                    "title": "Motor vehicle, bicycle and loading stalls",
                    "url": "https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=3&div=6",
                    "section": "Part 3, Division 6",
                },
            ],
        )
    findings.extend(snapshot.get("comparison_findings", []))
    if snapshot.get("comparison_unavailable"):
        finding(
            "comparison-unavailable",
            "Refresh the policy and zoning comparison",
            "The comparison inputs did not match the saved design or reference layers.",
            "Wait for drawings and zoning layers to save, then request a new report.",
            kind="unresolved_question",
        )
    # Attach descriptive evidence only after the quantity ledger is complete.
    # An allocation linked to multiple buildings cannot describe each independently.
    selections = snapshot.get("planning_selections") or {}
    for zone, building, identity in owners:
        facts = selections.get(zone["id"])
        if not facts or len(linked_by_zone[zone["id"]]) > 1:
            continue
        item = schedule.setdefault(identity, {"id": identity, "name": schedule_name(zone, building)})
        item["facts"] = list(facts)
        if (item.get("dwellings") or {}).get("basis") == "Catalogue estimate":
            plan = catalogue_planning_quantities(zone["properties"]) or {}
            bounds = plan.get("estimated_dwellings_range")
            if bounds and bounds[0] == bounds[1] and bounds[0] > 0 and plan.get("source_title"):
                item["facts"].append({"label": "Yield basis", "value": plan["source_title"]})

    def selected_rows(records):
        return [
            {"id": z["id"], "name": z["name"], "facts": selections[z["id"]]} for z in records if selections.get(z["id"])
        ]

    park_rows = selected_rows(parks)
    street_rows = selected_rows(roads)
    notes = []
    if selections:
        notes.append(
            "Uses and design features reflect the saved editor selections. Confirm assumed occupancies against the building programme."
        )
        labels = {fact["label"] for facts in selections.values() for fact in facts}
        references = []
        if labels & {"Calgary district examples", "Land-use screening", "Study district screening"}:
            references.append(
                {
                    "title": "City of Calgary Land Use Bylaw 1P2007",
                    "url": "https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html",
                }
            )
            notes.append(
                "Calgary district examples are illustrative. Check mapped designations and current parcel rules before relying on a screening result."
            )
        if park_rows:
            notes.append(
                "Individual park areas use full outlines. The site total excludes overlaps and areas outside the boundary."
            )
        if labels & {"Estimated approach capacity", "Study capacity", "Observed traffic", "Average weekday traffic"}:
            notes.append(
                "Traffic figures apply only to the named location and period. Signal estimates use the entered effective green time."
            )
        if "Estimated approach capacity" in labels:
            references.append(
                {
                    "title": "FHWA Traffic Signal Timing Manual, Chapter 3 · Signal capacity method",
                    "url": "https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm",
                }
            )
        if references:
            finding(
                "schedule-references",
                "Planning schedule references",
                "These references explain the screening rules and calculation methods used in the schedules.",
                "Check the applicable rules and project inputs before relying on a result.",
                kind="source_context",
                sources=references,
                basis="Editor planning references",
            )

    return {
        "method_version": "student-review-v3-catalogue-estimates",
        "metrics": metrics,
        "building_schedule": list(schedule.values()),
        **({"park_schedule": park_rows, "street_schedule": street_rows, "schedule_notes": notes} if selections else {}),
        "dwelling_count_note": dwelling_count_note,
        "findings": findings,
        "limitations": limitations,
        "scope_zone_count": len(zones),
        "boundary_name": boundary["name"] if boundary else None,
    }


def _overview_ratios(metric, by_key: dict[str, dict]) -> None:
    """Planning ratios built only from complete measurements in the same report.

    A ratio is reported as unknown when either input is unknown or incomplete,
    so a partial floor area never looks like a low FAR.
    """
    site = (by_key.get("site_area_m2") or {}).get("value")
    gfa_row = by_key.get("gfa_m2") or {}
    gfa = gfa_row.get("value") if gfa_row.get("label") == "Floor-area estimate" else None
    units_row = by_key.get("residential_units") or {}
    units = units_row.get("value") if "incomplete" not in str(units_row.get("label", "")) else None
    park = (by_key.get("park_area_m2") or {}).get("value")
    usable_site = site if site else None
    if usable_site and "planning_gfa_m2" in by_key:
        area = by_key["planning_gfa_m2"]["value"]
        metric(
            "planning_floor_area_ratio",
            "Estimated floor area ratio (FAR)",
            area / usable_site,
            "",
            f"Estimated gross floor area of {area:,.2f} m² divided by the entire site area of {site:,.2f} m².",
            0.6,
        )
    if usable_site and "planning_residential_units" in by_key:
        estimate = by_key["planning_residential_units"]
        hectares = usable_site / 10_000
        metric(
            "planning_units_per_hectare",
            "Estimated dwelling units per hectare",
            estimate["value"] / hectares,
            "units/ha",
            f"The estimated dwelling count range divided by {hectares:.4f} gross site hectares.",
            0.55,
            estimate["upper_value"] / hectares,
        )
    metric(
        "floor_area_ratio",
        "Floor area ratio (FAR)",
        gfa / usable_site if gfa is not None and usable_site else None,
        "",
        (
            f"Floor-area estimate ÷ site area = {gfa:,.0f} m² ÷ {usable_site:,.0f} m². Gross site, not parcel FAR; bylaw FAR is measured per parcel."
            if gfa is not None and usable_site
            else "Unknown: needs a site boundary and a complete floor-area estimate (no unknown storeys or unresolved allocations)."
        ),
        0.7 if gfa is not None and usable_site else 0,
    )
    metric(
        "units_per_hectare",
        "Dwelling units per hectare",
        units / (usable_site / 10_000) if units is not None and usable_site else None,
        "units/ha",
        (
            f"Residential units ÷ site area in hectares = {units:,.0f} ÷ {usable_site / 10_000:,.2f} ha. Gross density over the whole site, including streets and parks."
            if units is not None and usable_site
            else "Unknown: needs a site boundary and a complete residential unit count."
        ),
        0.6 if units is not None and usable_site else 0,
    )
    metric(
        "open_space_share",
        "Open space share of site",
        park / usable_site * 100 if park is not None and usable_site else None,
        "%",
        (
            f"Drawn park area ÷ site area = {park:,.0f} m² ÷ {usable_site:,.0f} m². Counts drawn parks and open spaces only, not yards or plazas inside development plots."
            if park is not None and usable_site
            else "Unknown: needs a site boundary and measured park geometry."
        ),
        0.9 if park is not None and usable_site else 0,
    )


def _tallest_building(metric, zones: list[dict], buildings: list[dict]) -> None:
    """Tallest known building in the proposal, for a district height screen.

    A catalogue placement uses its reviewed model height (native_model_contract);
    a drawn building uses its saved height in metres, or its linked building
    record. Unknown when no building has a height; the label says "incomplete"
    when some do not, so a missing height never reads as a low one.
    """
    by_id = {b["id"]: b for b in buildings}

    def positive(value):
        return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None

    heights: list[float] = []
    missing = 0
    for zone in zones:
        props = zone["properties"]
        if zone["zone_type"] not in {"building", "residential", "development_area"} or props.get(
            "ground_surface_material"
        ):
            continue
        facts = native_model_facts(props)
        height = positive(facts["dimensions_m"][2]) if facts else None
        if height is None:
            height = positive(props.get("height_m")) or positive(props.get("height"))
        if height is None:
            linked = [
                by_id.get(str(bid), {})
                for bid in ([zone["building_id"]] if zone["building_id"] else []) + zone["building_ids"]
            ]
            known = [h for h in (positive(b.get("height_m")) for b in linked) if h is not None]
            height = max(known) if known else None
        if height is None:
            missing += 1
        else:
            heights.append(height)
    if not heights:
        metric(
            "tallest_building_m",
            "Tallest building",
            None,
            "m",
            "Unknown: no building in the proposal has a height in metres.",
            0,
        )
        return
    metric(
        "tallest_building_m",
        "Tallest building (incomplete)" if missing else "Tallest building",
        max(heights),
        "m",
        f"Highest of {len(heights)} building height{'s' if len(heights) != 1 else ''}: reviewed catalogue model heights and saved heights of drawn buildings"
        + (f"; {missing} more have no height." if missing else ".")
        + " Measured to the model top, not bylaw grade; roof features may be exempt.",
        0.6 if missing else 0.8,
    )


def select_policy_sources(records: list[ChunkRecord], site_facts: dict) -> list[dict]:
    ranked = rank_chunks(
        records,
        build_query_terms(site_facts, ["housing", "pedestrian", "pathway", "public space", "height"]),
        top_k=4,
        max_total_chars=12000,
    )
    return [
        {
            "title": item.document_title,
            "url": item.source_url,
            "page": item.page_start,
            "section": item.section_label,
            "excerpt": item.text[:1200],
            "chunk_id": item.chunk_id,
        }
        for item in ranked
    ]


def snapshot_drawing(snapshot: dict) -> str:
    """A measurable plan drawing of the saved report scope, preserving holes."""
    records = scoped_zones(snapshot)
    records = [*records, *({**parcel, "zone_type": "site_boundary"} for parcel in _site_boundary_records(snapshot))]
    valid = [(record, _shape(record)) for record in records]
    valid = [(record, geom) for record, geom in valid if geom is not None]
    if not valid:
        return "<p>No measurable geometry in this snapshot.</p>"
    extent = unary_union([geom for _, geom in valid])
    transformer = local_metric_transformer(extent)
    projected = [(record, project_geometry(geom, transformer)) for record, geom in valid]
    minx, miny, maxx, maxy = unary_union([geom for _, geom in projected]).bounds
    span = max(maxx - minx, maxy - miny, 1)
    padding = span * 0.06
    width, height = maxx - minx + padding * 2, maxy - miny + padding * 2
    paths = []
    colors = {
        "green_space": "#94c7a6",
        "road": "#a3abb3",
        "building": "#9280bb",
        "residential": "#9280bb",
        "water": "#90c5db",
        "development_area": "#e1c897",
        "parking": "#ccd0d5",
    }
    for record, geom in projected:
        polygons = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
        commands = []
        for polygon in polygons:
            for ring in [polygon.exterior, *polygon.interiors]:
                coordinates = [(x - minx + padding, maxy - y + padding) for x, y in ring.coords]
                commands.append("M " + " L ".join(f"{x:.2f},{y:.2f}" for x, y in coordinates) + " Z")
        is_boundary = record["zone_type"] == "site_boundary"
        color = "none" if is_boundary else colors.get(record["zone_type"], "#ddd")
        dash = ' stroke-dasharray="4 3"' if is_boundary else ""
        paths.append(
            f'<path d="{" ".join(commands)}" fill="{color}" fill-rule="evenodd" stroke="#314c47" stroke-width="{span * 0.002:.3f}"{dash}><title>{html.escape(record["name"])}</title></path>'
        )
    visible_ids = {record["id"] for record in records}
    for park in (snapshot.get("park_access_snapshot") or {}).get("parks", []):
        if park["parkZoneId"] not in visible_ids or park["status"] != "connected":
            continue
        for route in park.get("connections", []):
            coords = [transformer.transform(lon, lat) for lon, lat in route["path"]]
            points = " ".join(f"{x - minx + padding:.2f},{maxy - y + padding:.2f}" for x, y in coords)
            paths.append(
                f'<polyline points="{points}" fill="none" stroke="#a77b3f" stroke-width="{float(route["widthM"]):.2f}"><title>Client-derived park approach</title></polyline>'
            )
    return f'<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Saved proposal plan" viewBox="0 0 {width:.2f} {height:.2f}" style="width:100%;max-height:460px;background:#f5f6f2">{"".join(paths)}</svg><p class="meta">Saved plan geometry · north up · drawing extent {width:.0f} × {height:.0f} m · purple buildings, green parks, gray roads, sand development allocations; dashed site boundary. Brown lines, when present, are client-derived park approaches.</p>'


_PROPOSAL_METRICS = (
    "site_area_m2",
    "building_count",
    "residential_units",
    "retail_units",
    "gfa_m2",
    "gfa_ft2",
    "floor_area_ratio",
    "units_per_hectare",
    "tallest_building_m",
    "park_area_m2",
    "open_space_share",
    "street_area_m2",
    "ground_surface_area_m2",
    "site_assessment_cad",
)


def report_presentation(analysis: dict, decisions: dict) -> dict:
    def numeric(value):
        return type(value) in (int, float) and math.isfinite(value)

    metrics = {}
    for row in analysis["metrics"]:
        value, upper = row["value"], row.get("upper_value")
        if numeric(value) and (upper is None or (numeric(upper) and upper >= value)):
            metrics[row["key"]] = row
    if "building_schedule" in analysis and metrics.get("retail_units", {}).get("value") == 0:
        # A structural zero for a scope without retail is not a recorded shop count.
        if not any("retail_units" in row for row in analysis["building_schedule"]):
            metrics.pop("retail_units")
    metric_keys = list(metrics)
    if "building_schedule" in analysis:
        metric_keys = [
            "planning_" + key if "planning_" + key in metrics else key
            for key in _PROPOSAL_METRICS
            if key in metrics or "planning_" + key in metrics
        ]
    elif any(row["key"] == "building_count" for row in analysis["metrics"]):
        # Archived reports retain the supported measurements previously shown in their exports.
        duplicates = {"recorded_units", "catalogue_dwellings", "compiled_detached_dwellings"}
        metric_keys = [key for key in metrics if key not in duplicates and f"planning_{key}" not in metrics]

    reviews, sources = [], []
    for finding in analysis["findings"]:
        key = finding["id"]
        if key not in decisions and (
            key in {"outside-boundary", "geometry", "alternatives"}
            or (key.startswith("park-access-") and finding["kind"] != "source_context")
            or ((finding.get("comparison") or {}).get("status") == "potential_conflict" and finding["sources"])
        ):
            reviews.append(key)
        if key not in decisions and (
            key in {"setback-review", "parking-review"}
            or (key == "site-assessment" and "site_assessment_cad" not in metrics)
        ):
            continue
        if finding["sources"]:
            sources.append(key)
    return {"metric_keys": metric_keys, "review_finding_ids": reviews, "source_finding_ids": sources}


def report_html(report: dict, snapshot: dict, decision_history: list[dict]) -> str:
    """Self-contained printable submission, including the original plan and response authors."""

    def esc(value: Any) -> str:
        return html.escape(str(value if value is not None else ""), quote=True)

    analysis = report["analysis"]
    presentation = report.get("presentation") or report_presentation(analysis, report["decisions"])
    by_key = {m["key"]: m for m in analysis["metrics"]}
    display_metrics = [by_key[key] for key in presentation["metric_keys"]]
    historical_notice = (
        '<p class="notice">Historical measurement method: placement plots may have been counted as building footprint or floor area. Request a new report for corrected quantities; this saved record remains unchanged.</p>'
        if analysis.get("method_version")
        not in {"student-review-v2-placement-plots", "student-review-v3-catalogue-estimates"}
        else ""
    )

    def quantity_text(row: dict, unit: str) -> str:
        def number(value):
            return f"{value:,.2f}".rstrip("0").rstrip(".")

        value = number(row["value"])
        if row.get("upper_value") is not None and row["upper_value"] > row["value"]:
            value += f"–{number(row['upper_value'])}"
        return (value + " " + unit).strip()

    rows = "".join(
        f"<tr><th scope='row'>{esc(m['label'])}</th><td>{esc(quantity_text(m, m['unit']))}</td><td>{esc(m['derivation'])}</td></tr>"
        for m in display_metrics
    )
    quantities_section = (
        f"<h2>Proposal quantities</h2>{historical_notice}"
        '<table aria-label="Proposal quantities"><thead><tr><th>Measure</th><th>Value</th><th>Basis</th></tr></thead>'
        f"<tbody>{rows}</tbody></table>"
        if rows
        else historical_notice
    )
    if analysis.get("dwelling_count_note"):
        quantities_section += f'<p class="notice">{esc(analysis["dwelling_count_note"])}</p>'

    def fact_list(row):
        return "".join(
            f'<div class="schedule-fact"><span>{esc(fact["label"])}</span> <span>{esc(fact["value"])}</span></div>'
            for fact in row.get("facts", [])
        )

    schedule_rows = []
    for building in analysis.get("building_schedule", []):
        entries = []
        for key, unit in (
            ("dwellings", "dwellings"),
            ("floor_area_m2", "m² gross floor area"),
            ("retail_units", "retail units"),
        ):
            quantity = building.get(key)
            if quantity is None:
                continue
            if key == "dwellings" and quantity["value"] == quantity.get("upper_value", quantity["value"]) == 1:
                unit = "dwelling"
            entries.append(
                f'<li>{esc(quantity_text(quantity, unit))} <span class="meta">· {esc(quantity["basis"])}</span></li>'
            )
        amounts = f'<ul>{"".join(entries)}</ul>' if entries else ""
        schedule_rows.append(
            f'<tr><th scope="row">{esc(building["name"])}</th><td>{amounts}{fact_list(building)}</td></tr>'
        )
    heading = (
        "Quantities and planning information"
        if any(b.get("facts") for b in analysis.get("building_schedule", []))
        else "Quantities"
    )
    schedule_section = (
        f'<h2>Building schedule</h2><table aria-label="Building schedule"><thead><tr><th>Building or area</th><th>{heading}</th></tr></thead>'
        f'<tbody>{"".join(schedule_rows)}</tbody></table>'
        if schedule_rows
        else ""
    )

    for key, title, column in (
        ("park_schedule", "Park schedule", "Park or open space"),
        ("street_schedule", "Street schedule", "Street or route"),
    ):
        if not analysis.get(key):
            continue
        body = "".join(
            f'<tr><th scope="row">{esc(row["name"])}</th><td>{fact_list(row)}</td></tr>' for row in analysis[key]
        )
        schedule_section += (
            f'<h2>{title}</h2><table aria-label="{title}"><thead><tr><th>{column}</th>'
            f"<th>Planning information</th></tr></thead><tbody>{body}</tbody></table>"
        )
    schedule_section += "".join(f'<p class="meta">{esc(note)}</p>' for note in analysis.get("schedule_notes", []))

    reviews, sections = [], []
    review_ids = set(presentation["review_finding_ids"])
    source_ids = set(presentation["source_finding_ids"])
    sources: dict[tuple[str, str, int | None], tuple[int, dict[tuple[str, str, str], None]]] = {}
    for finding in analysis["findings"]:
        source_numbers = set()
        if finding["id"] in source_ids:
            for source in finding["sources"]:
                key = (source["title"], source.get("url") or "", source.get("page"))
                number, notes = sources.setdefault(key, (len(sources) + 1, {}))
                notes[
                    (source.get("section") or "", source.get("excerpt") or "", source.get("context_created_at") or "")
                ] = None
                source_numbers.add(number)
        links = ", ".join(f'<a href="#report-source-{number}">[{number}]</a>' for number in sorted(source_numbers))
        citations = f'<p class="meta">Sources {links}</p>' if links else ""
        if finding["id"] in review_ids:
            reviews.append(
                f'<li><strong>{esc(finding["title"])}</strong> · {esc(finding["location"]["label"])}'
                f'<p>{esc(finding["observation"])} {esc(finding["recommendation"])}</p>{citations}</li>'
            )
        response = report["decisions"].get(finding["id"])
        if not response:
            continue
        follow_through = (
            f'<p><b>Follow-through:</b> {esc(response["follow_through"])}</p>' if response["follow_through"] else ""
        )
        student = (
            f"<p><b>Student choice:</b> {esc(response['choice'])} · {esc(response['author_name'])} · {esc(response['updated_at'])}</p>"
            f"<p class='reason'>{esc(response['rationale'])}</p>{follow_through}"
        )
        uncertainty = f'<p><b>Uncertainty:</b> {esc(finding["uncertainty"])}</p>' if finding["uncertainty"] else ""
        sections.append(
            f"<section><h2>{esc(finding['title'])}</h2><p class='meta'>{esc(finding['kind'].replace('_', ' '))} · {esc(finding['location']['label'])}</p>"
            + (
                f"<p><b>{'Local plan intent' if finding['comparison']['group'] == 'local_plan' else 'Student-proposed zoning'}:</b> {esc(finding['comparison']['expected'])}</p>"
                f"<p><b>Your design:</b> {esc(finding['comparison']['proposed'])}</p><p><b>Comparison:</b> {esc(finding['comparison']['status'].replace('_', ' '))} · preliminary screening</p>"
                if finding.get("comparison")
                else ""
            )
            + f"<p>{esc(finding['observation'])}</p>"
            f"<p><b>Basis:</b> {esc(finding['basis'])}</p>{uncertainty}{citations}{student}</section>"
        )

    review_section = f'<section><h2>Items to review</h2><ul>{"".join(reviews)}</ul></section>' if reviews else ""
    source_entries = []
    for (name, url, page), (number, notes) in sources.items():
        title = esc(name)
        if url.startswith(("https://", "http://")):
            title = f'<a href="{esc(url)}">{title}</a>'
        page_label = f" · p. {esc(page)}" if page is not None else ""
        details = []
        for section, excerpt, context_date in notes:
            if section:
                details.append(f'<p class="meta">{esc(section)}</p>')
            if excerpt:
                details.append(f"<blockquote>{esc(excerpt)}</blockquote>")
            if context_date:
                details.append(
                    f'<p class="meta">Site context captured {esc(context_date)}. Verify current applicability.</p>'
                )
        source_entries.append(f'<li id="report-source-{number}">{title}{page_label}{"".join(details)}</li>')
    sources_section = f'<section><h2>Sources</h2><ol>{"".join(source_entries)}</ol></section>' if source_entries else ""

    # The exact saved geometry is embedded as an inert JSON download for audit.
    # Escape '<' even in a script application/json block to prevent closing it.
    snapshot_json = json.dumps(snapshot, ensure_ascii=False).replace("<", "\\u003c")
    history = "".join(
        f"<li>{esc(item['author_name'])} · {esc(item['updated_at'])} · {esc(item['finding_id'])}: {esc(item['choice'])}<p class='reason'>{esc(item['rationale'])}</p><p>{esc(item['follow_through'])}</p></li>"
        for item in decision_history
    )
    inventory = "".join(
        f"<tr><td>{esc(z['name'])}</td><td>{esc(z['zone_type'])}</td><td>{esc(z['id'])}</td></tr>"
        for z in scoped_zones(snapshot)
    )
    stale = (
        "The proposal has changed since this report. This submission describes the saved version below."
        if report["is_stale"]
        else "This report matches the current saved proposal at export time."
    )
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{esc(report['project_name'])} — planning report</title>
<style>
body{{font:15px/1.5 system-ui,sans-serif;color:#172b2a;max-width:920px;margin:36px auto;padding:0 24px}}
h1{{font-size:30px}}h2{{font-size:20px;margin:20px 0 8px}}
.meta{{color:#536b68;font-size:12px}}.notice{{padding:12px;background:#edf5f2;border-left:4px solid #327565}}
table{{border-collapse:collapse;width:100%;font-size:12px}}
td,th{{border-bottom:1px solid #ccd8d4;padding:7px;text-align:left;vertical-align:top}}
table[aria-label="Proposal quantities"] th:first-child{{width:26%}}
table[aria-label="Proposal quantities"] td:nth-child(2){{white-space:nowrap;font-variant-numeric:tabular-nums}}
td ul{{margin:0;padding:0;list-style:none}}li p{{margin:3px 0 9px}}
table[aria-label$="schedule"]{{table-layout:fixed;overflow-wrap:anywhere}}
table[aria-label$="schedule"] th:first-child{{width:27%}}
.schedule-fact{{display:grid;grid-template-columns:13em minmax(0,1fr);column-gap:8px}}
.schedule-fact span:first-child{{color:#486663;font-weight:500}}
@media screen and (max-width:620px){{.schedule-fact{{display:block}}.schedule-fact span{{display:block}}}}
blockquote{{margin:8px 0;color:#405652;font-size:13px}}
.reason{{white-space:pre-wrap}}section{{border-bottom:1px solid #ccd8d4;padding-bottom:12px}}
@page{{size:A4;margin:15mm}}
@media print{{
    body{{margin:0;padding:0;max-width:none}} h2{{break-after:avoid}}
    tr,svg{{break-inside:avoid}} svg{{max-height:290px !important}}
    blockquote{{font-size:12px;line-height:1.4;margin:5px 0 9px}} ol li{{break-inside:avoid}}
    .schedule-fact{{font-size:11.5px;line-height:1.45}}
    a{{color:inherit}} .print-hidden{{display:none}}
}}
</style></head><body>
<h1>{esc(report['project_name'])}</h1><p>Quantitative planning report</p>
<p class="meta">Requested by {esc(report['requested_by_name'])} · {esc(report['created_at'])}<br>Report {esc(report['id'])} · Plan version {esc(report['plan_version'])} · Response revision {esc(report['response_revision'])}</p>
<p class="meta">{esc(stale)} Quantities describe the saved concept design.</p>
{quantities_section}{schedule_section}{review_section}
<h2>The saved proposal</h2>{snapshot_drawing(snapshot)}
{''.join(sections)}{sources_section}
<details class="print-hidden"><summary>Saved proposal inventory and scope</summary><table><tr><th>Area</th><th>Type</th><th>Stable ID</th></tr>{inventory}</table>
<ul>{''.join('<li>'+esc(x)+'</li>' for x in analysis['limitations'])}</ul></details>
{('<h2>Earlier saved responses</h2><ul>' + history + '</ul>') if history else ''}
<p class="meta print-hidden">Use your browser’s Print command to save this report as PDF. The geometry snapshot is embedded in this HTML for traceability.</p><script type="application/json" id="plan-snapshot">{snapshot_json}</script></body></html>"""
