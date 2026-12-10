import copy
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError
from shapely.geometry import Polygon, mapping

from app.api.v1 import student_reports as routes
from app.models.student_report import StudentPlanningReport
from app.schemas.student_report import StudentDecisionRequest
from app.services.student_report import (
    analyze_snapshot,
    build_snapshot,
    digest,
    report_html,
    select_policy_sources,
    snapshot_drawing,
)
from app.services.policy_intelligence.retrieval import ChunkRecord


def rectangle(x=0, y=0, width=0.001, height=0.001):
    lon, lat = -114.07 + x, 51.04 + y
    return Polygon(
        [
            (lon, lat),
            (lon + width, lat),
            (lon + width, lat + height),
            (lon, lat + height),
            (lon, lat),
        ]
    )


def zone(kind, geom=None, **props):
    return SimpleNamespace(
        id=uuid.uuid4(),
        name=kind.title(),
        zone_type=kind,
        geometry=geom if geom is not None else rectangle(),
        properties=props,
        is_active_boundary=kind == "site_boundary",
        building_id=None,
        building_ids=[],
    )


def snapshot(zones, buildings=None, references=None):
    project = SimpleNamespace(name="Student community", description="Our vision", site_boundary=None)
    return build_snapshot(project, zones, buildings or [], references or [], None)


def values(analysis):
    return {metric["key"]: metric["value"] for metric in analysis["metrics"]}


def test_report_includes_saved_assessment_with_provenance_and_excludes_changed_site():
    boundary = zone("site_boundary")
    assessment = {
        "boundary_id": str(boundary.id),
        "roll_year": 2026,
        "full_property_assessed_total": 500000,
        "area_weighted_estimate": 350000,
        "partial_property_count": 1,
        "property_count": 2,
        "missing_value_count": 0,
        "complete": True,
        "assessed_coverage_pct": 90,
        "fetched_at": "2026-10-08T12:00:00Z",
        "source_url": "https://data.calgary.ca/test",
    }
    project = SimpleNamespace(
        name="Trial",
        description="",
        site_boundary=None,
        metadata_={
            "site_assessment": {
                "boundary_id": str(boundary.id),
                "coordinates": list(boundary.geometry.exterior.coords),
                "assessment": assessment,
            }
        },
    )
    plan = build_snapshot(project, [boundary], [], [], None)
    analysis = analyze_snapshot(plan)
    assert values(analysis)["site_assessment_cad"] == 350000
    assert values(analysis)["property_assessment_cad"] == 500000
    evidence = next(f for f in analysis["findings"] if f["id"] == "site-assessment")
    assert "2026-10-08" in evidence["observation"]
    assert "prorat" in evidence["uncertainty"].lower()
    assert evidence["sources"][0]["url"] == assessment["source_url"]
    rendered = report_html(
        {
            "analysis": analysis,
            "project_name": "Trial",
            "created_at": "2026-10-08",
            "plan_version": "trial",
            "is_stale": False,
            "decisions": {},
            "requested_by_name": "Student",
            "id": "report",
            "response_revision": 0,
        },
        plan,
        [],
    )
    assert assessment["source_url"] in rendered
    assert "350000" in rendered
    boundary.geometry = rectangle(x=0.001)
    changed = build_snapshot(project, [boundary], [], [], None)
    assert changed.get("site_assessment") is None
    assert "site_assessment_cad" not in values(analyze_snapshot(changed))
    assert digest(plan) != digest(changed)


def test_exact_catalogue_dwelling_programmes_are_counted_without_plot_floor_area():
    props = dict(
        pick_place_asset="clay_affordable_aspen_original",
        development_selected_variant_id="affordable_aspen_original",
        pick_place_model_revision="affordable-aspen-clay-v003",
        floor_count=3,
    )
    plan = snapshot([zone("building", **props), zone("building", **props)])
    result = values(analyze_snapshot(plan))
    assert result["catalogue_dwellings"] == 24
    assert result["recorded_units"] is None
    assert result["gfa_m2"] is None
    plan["zones"][0]["properties"]["unit_count"] = 10
    result = values(analyze_snapshot(plan))
    assert result["catalogue_dwellings"] == 12
    assert result["recorded_units"] == 10
    plan["zones"][1]["properties"]["pick_place_model_revision"] = "unknown"
    assert values(analyze_snapshot(plan))["catalogue_dwellings"] is None


def test_native_office_estimate_counts_its_floor_area_once_after_compilation():
    compiled = SimpleNamespace(
        id=uuid.uuid4(),
        name="Courtyard office",
        footprint=rectangle(),
        height_meters=7.4,
        floor_count=2,
        specifications={},
    )
    office = zone(
        "building",
        building_geometry_basis="placement_plot",
        pick_place_asset="clay_brick_timber_two_storey_office",
        development_selected_variant_id="brick_timber_two_storey_office",
        pick_place_model_revision="brick-timber-courtyard-office-clay-v004",
        floor_count=2,
    )
    office.building_id = compiled.id
    plan = snapshot([office], [compiled])
    result = values(analyze_snapshot(plan))
    assert result["gfa_m2"] == 224
    assert result["gfa_ft2"] == pytest.approx(2411.12, abs=0.01)
    assert result["building_footprint_m2"] is None
    plan["zones"][0]["properties"]["pick_place_model_revision"] = "old-revision"
    assert values(analyze_snapshot(plan))["gfa_m2"] is None


def test_proposed_study_area_is_separate_clipped_and_deduplicated():
    boundary = zone("site_boundary")
    collection = {
        "type": "FeatureCollection",
        "_citypromptStudy": {"schema": 1, "condition": "proposed"},
        "features": [
            {"type": "Feature", "id": str(i), "properties": {"label": "MU-1"}, "geometry": mapping(rectangle())}
            for i in range(2)
        ],
    }
    layer = SimpleNamespace(
        id=uuid.uuid4(),
        name="Proposed",
        kind="geojson",
        source_url=None,
        source_filename="study.geojson",
        source_crs="EPSG:4326",
        feature_count=2,
        feature_collection=collection,
    )
    result = values(analyze_snapshot(snapshot([boundary], references=[layer])))
    assert result["proposed_zoning_area_m2"] == result["site_area_m2"]
    assert result["development_land_m2"] == 0
    collection["_citypromptStudy"]["condition"] = "existing"
    assert values(analyze_snapshot(snapshot([boundary], references=[layer])))["proposed_zoning_area_m2"] == 0


def test_policy_map_context_is_bound_to_saved_boundary_and_is_explicitly_a_summary():
    from app.services.student_report import bind_policy_map_evidence
    from app.schemas.student_report import PolicyMapEvidence

    boundary = zone("site_boundary")
    plan = snapshot([boundary])
    evidence = PolicyMapEvidence(
        boundary_coordinates=list(boundary.geometry.exterior.coords),
        sources=[
            {
                "title": "Westbrook: City Civic and Recreation",
                "url": "https://www.calgary.ca/plan.pdf",
                "excerpt": "2025 edition. Public recreation land.",
            }
        ],
    )
    bound = bind_policy_map_evidence(evidence, plan)
    assert bound[0]["excerpt"].startswith("Map-derived student summary")
    plan["map_policy_sources"] = bound
    report = analyze_snapshot(plan)
    finding = next(f for f in report["findings"] if f["id"] == "city-documents")
    assert finding["kind"] == "source_context"
    assert finding["sources"][0]["title"].startswith("Westbrook")
    plan["zones"][0]["geometry"] = mapping(rectangle(x=0.1))
    assert bind_policy_map_evidence(evidence, plan) == []


def test_comparisons_bind_saved_design_and_reject_changed_geometry_or_reference():
    from app.services.student_report import bind_plan_comparisons
    from app.schemas.student_report import PolicyMapEvidence

    boundary, building = zone("site_boundary"), zone("building")
    plan = snapshot([boundary, building])
    payload = dict(
        boundary_coordinates=list(boundary.geometry.exterior.coords),
        sources=[],
        design_inputs={
            "zones": [
                {"id": z["id"], "coordinates": z["geometry"]["coordinates"][0], "properties": z["properties"]}
                for z in plan["zones"]
            ],
            "references": [],
        },
        comparisons=[
            {
                "id": "test",
                "kind": "source_context",
                "title": "Compare zoning",
                "observation": "Check use",
                "recommendation": "Explain",
                "basis": "Map comparison",
                "uncertainty": "Screen only",
                "sources": [],
                "location": {"label": "Building", "zone_ids": [str(building.id)]},
                "comparison": {
                    "group": "proposed_zoning",
                    "status": "review",
                    "expected": "R-CG",
                    "proposed": "Housing",
                },
            }
        ],
    )
    evidence = PolicyMapEvidence.model_validate(payload)
    result = bind_plan_comparisons(evidence, plan)
    assert result[0]["comparison"]["expected"] == "R-CG"
    plan["comparison_findings"] = result
    analysis = analyze_snapshot(plan)
    assert any(f.get("comparison") for f in analysis["findings"])
    plan["zones"][1]["geometry"] = mapping(rectangle(x=0.002))
    assert not bind_plan_comparisons(evidence, plan)
    plan = snapshot([boundary, building])
    plan["references"] = [{"id": "new-layer", "data_version": "changed"}]
    assert not bind_plan_comparisons(evidence, plan)
    from app.schemas.student_report import ComparisonReferenceInput

    evidence.design_inputs.references = [ComparisonReferenceInput(id="new-layer", content_hash="correct")]
    plan["references"][0]["content_hash"] = "correct"
    assert bind_plan_comparisons(evidence, plan)
    plan["references"][0]["content_hash"] = "edited"
    assert not bind_plan_comparisons(evidence, plan)
    evidence.design_inputs.references = []
    plan["references"] = []
    evidence.comparisons[0].location.zone_ids = ["another-project"]
    assert not bind_plan_comparisons(evidence, plan)


def test_housing_is_never_invented_for_commercial_or_industrial():
    plan = snapshot(
        [
            zone("site_boundary", rectangle(width=0.01, height=0.01)),
            zone("building", floors=4, development_type="commercial", unit_count=99),
            zone(
                "building",
                rectangle(x=0.002),
                floors=3,
                development_type="industrial",
                unit_count=70,
            ),
        ]
    )
    metrics = values(analyze_snapshot(plan))
    assert metrics["gfa_m2"] > 0
    assert metrics["recorded_units"] is None


def detached_fixture(*, compiled=True, unit_estimate=99):
    from app.services.residual_landscape import community_3d_source_hash

    parcel = zone(
        "building",
        floors=2,
        development_type="residential_single_family",
        development_archetype_id="detached_contemporary_infill",
        unit_count=unit_estimate,
    )
    building = SimpleNamespace(
        id=uuid.uuid4(),
        name="Housing plot",
        footprint=parcel.geometry,
        floor_count=2,
        height_meters=8,
        specifications={},
    )
    parcel.building_id = building.id
    parcel.building_ids = [str(building.id)]
    if compiled:
        building.specifications["legoAssembly"] = {
            "fit": {"placement_mode": "detached_lots", "dwelling_count": 3},
            "instances": [
                {"segment_id": f"dwelling-{i}", "role": role} for i in range(3) for role in ("podium", "floor", "roof")
            ],
        }
        parcel.properties["community_3d"] = {
            "state": "compiled",
            "source_hash": community_3d_source_hash(parcel.zone_type, parcel.geometry, parcel.properties),
        }
    return parcel, building


def test_compiled_detached_units_count_houses_once_and_never_count_yards_as_floor_area():
    parcel, building = detached_fixture()
    report = analyze_snapshot(snapshot([parcel], [building]))
    metrics = values(report)
    assert metrics["compiled_detached_dwellings"] == 3
    assert metrics["detached_plots_pending"] == 0
    assert metrics["recorded_units"] is None  # superseded student estimate, not added twice
    assert metrics["building_footprint_m2"] is None
    assert metrics["gfa_m2"] is None
    assert {"floor-area-inputs", "detached-housing-quantities"}.issubset(f["id"] for f in report["findings"])


def test_compiled_detached_recipe_linked_twice_does_not_double_dwellings():
    parcel, building = detached_fixture()
    duplicate = copy.deepcopy(parcel)
    duplicate.id = uuid.uuid4()
    metrics = values(analyze_snapshot(snapshot([parcel, duplicate], [building])))
    assert metrics["compiled_detached_dwellings"] == 3


def test_native_single_detached_landmark_is_one_dwelling_without_guessing_floor_area():
    parcel, building = detached_fixture()
    building.specifications["legoAssembly"] = {
        "fit": {"assembly_mode": "fixed_landmark", "native_scale_locked": True},
        "instances": [{"segment_id": "landmark", "role": "assembled"}],
    }
    metrics = values(analyze_snapshot(snapshot([parcel], [building])))
    assert metrics["compiled_detached_dwellings"] == 1
    assert metrics["detached_plots_pending"] == 0
    assert metrics["gfa_m2"] is None
    building.specifications["legoAssembly"]["fit"]["native_scale_locked"] = False
    assert values(analyze_snapshot(snapshot([parcel], [building])))["compiled_detached_dwellings"] is None


@pytest.mark.parametrize(
    "automatic_properties",
    [
        {
            "development_archetype_id": "calgary_modern_infill_house",
            "development_selected_variant_id": "infill_duplex",
            "pick_place_asset": "clay_side_by_side_duplex",
            "pick_place_model_revision": "calgary-side-by-side-duplex-clay-v004",
        },
        {"development_archetype_id": "calgary_modern_infill_house", "development_selected_variant_id": "infill_duplex"},
        {"pick_place_automatic_3d": True},
    ],
)
def test_one_assembled_catalogue_mesh_does_not_certify_one_dwelling(automatic_properties):
    from app.services.residual_landscape import community_3d_source_hash

    parcel, building = detached_fixture(unit_estimate=None)
    parcel.properties.update(automatic_properties)
    building.specifications["legoAssembly"] = {
        "fit": {"assembly_mode": "fixed_landmark", "native_scale_locked": True},
        "instances": [{"segment_id": "landmark", "role": "assembled"}],
    }
    parcel.properties["community_3d"]["source_hash"] = community_3d_source_hash(
        parcel.zone_type, parcel.geometry, parcel.properties
    )
    report = analyze_snapshot(snapshot([parcel], [building]))
    metrics = values(report)
    assert metrics["compiled_detached_dwellings"] is None
    assert metrics["detached_plots_pending"] == 1
    pending = next(m for m in report["metrics"] if m["key"] == "detached_plots_pending")
    assert "unverified" in pending["label"].lower()
    finding = next(f for f in report["findings"] if f["id"] == "detached-housing-quantities")
    assert "rebuild" not in finding["recommendation"].lower()


def test_direct_zone_storeys_use_canonical_floor_count():
    report = analyze_snapshot(snapshot([zone("building", floor_count=4)]))
    metrics = values(report)
    assert metrics["gfa_m2"] == pytest.approx(metrics["building_footprint_m2"] * 4, abs=0.03)


@pytest.mark.parametrize("stale_recipe", [False, True])
def test_detached_missing_or_stale_recipe_requires_compile_and_labels_recorded_estimate(stale_recipe):
    parcel, building = detached_fixture(compiled=stale_recipe, unit_estimate=6)
    if stale_recipe:
        parcel.geometry = rectangle(width=0.003)
    report = analyze_snapshot(snapshot([parcel], [building]))
    metrics = values(report)
    assert metrics["compiled_detached_dwellings"] is None
    assert metrics["detached_plots_pending"] == 1
    assert metrics["recorded_units"] == 6
    assert metrics["gfa_m2"] is None
    recorded = next(metric for metric in report["metrics"] if metric["key"] == "recorded_units")
    assert "estimates" in recorded["label"]


def test_detached_recipe_inconsistent_count_is_not_reported_as_compiled_housing():
    parcel, building = detached_fixture()
    building.specifications["legoAssembly"]["fit"]["dwelling_count"] = 999
    metrics = values(analyze_snapshot(snapshot([parcel], [building])))
    assert metrics["compiled_detached_dwellings"] is None
    assert metrics["detached_plots_pending"] == 1


@pytest.mark.parametrize(
    "automatic_properties",
    [
        {"pick_place_automatic_3d": True},
        {"pick_place_asset": "validation_infill_flat_roof_minimal", "validation_fixed_fixture": True},
    ],
)
def test_automatic_models_keep_unknown_quantities_without_requesting_a_hidden_rebuild(automatic_properties):
    parcel, building = detached_fixture(compiled=False)
    parcel.properties.update(automatic_properties)
    report = analyze_snapshot(snapshot([parcel], [building]))
    assert values(report)["compiled_detached_dwellings"] is None
    metric = next(m for m in report["metrics"] if m["key"] == "detached_plots_pending")
    assert metric["value"] == 1
    assert "unverified" in metric["label"].lower()
    finding = next(f for f in report["findings"] if f["id"] == "detached-housing-quantities")
    assert "rebuild" not in finding["recommendation"].lower()
    assert "automatically" in finding["recommendation"]


def test_mixed_automatic_and_legacy_plots_explain_both_quantity_workflows():
    automatic, _ = detached_fixture(compiled=False)
    automatic.properties["pick_place_asset"] = "validation_infill_flat_roof_minimal"
    legacy, _ = detached_fixture(compiled=False)
    report = analyze_snapshot(snapshot([automatic, legacy]))
    finding = next(f for f in report["findings"] if f["id"] == "detached-housing-quantities")
    assert "automatically" in finding["recommendation"]
    assert "legacy" in finding["recommendation"].lower()
    assert "Build or refresh Community 3D" in finding["recommendation"]


@pytest.mark.parametrize("bad_field", ["legoAssembly", "fit", "instances", "segment_id", "community_3d"])
def test_malformed_detached_metadata_is_reported_as_unknown(bad_field):
    parcel, building = detached_fixture()
    if bad_field == "community_3d":
        parcel.properties[bad_field] = "invalid"
    elif bad_field == "legoAssembly":
        building.specifications[bad_field] = "invalid"
    elif bad_field == "segment_id":
        building.specifications["legoAssembly"]["instances"][0][bad_field] = ["invalid"]
    else:
        building.specifications["legoAssembly"][bad_field] = "invalid"
    metrics = values(analyze_snapshot(snapshot([parcel], [building])))
    assert metrics["compiled_detached_dwellings"] is None
    assert metrics["detached_plots_pending"] == 1


def test_development_parcel_is_not_a_building_footprint_and_zero_parks_are_reported():
    plan = snapshot(
        [
            zone("site_boundary", rectangle(width=0.01, height=0.01)),
            zone("development_area", floors=20),
        ]
    )
    report = analyze_snapshot(plan)
    metrics = values(report)
    assert metrics["development_land_m2"] > 0
    assert metrics["building_footprint_m2"] is None
    assert metrics["gfa_m2"] is None
    assert "floor-area-inputs" in {f["id"] for f in report["findings"]}
    assert "open-space" in {f["id"] for f in report["findings"]}


def test_linked_footprint_not_counted_twice_and_unknown_floors_are_not_guessed():
    building = SimpleNamespace(
        id=uuid.uuid4(),
        name="Office",
        footprint=rectangle(width=0.0002),
        floor_count=3,
        height_meters=10,
        specifications={},
    )
    parcel = zone("development_area", floors=20)
    parcel.building_id = building.id
    plan = snapshot([zone("site_boundary", rectangle(width=0.01, height=0.01)), parcel], [building])
    metrics = values(analyze_snapshot(plan))
    assert metrics["gfa_m2"] == pytest.approx(metrics["building_footprint_m2"] * 3, abs=0.02)
    building.floor_count = None
    report = analyze_snapshot(snapshot([parcel], [building]))
    assert values(report)["gfa_m2"] is None
    assert "floor-area-inputs" in {f["id"] for f in report["findings"]}


def test_authored_model_plot_is_not_floor_area_and_plot_growth_does_not_change_gfa():
    parcel = zone(
        "building",
        rectangle(width=0.0003),
        floors=2,
        pick_place_asset="validation_minimalist_infill_brick_monolith",
        development_selected_variant_id="minimalist_infill_brick_monolith",
        pick_place_model_revision="97f91c15feddd9c2bf0595f61266aa08fa85cb140f70cd2271ff75d3a33f1de7",
    )
    building = SimpleNamespace(
        id=uuid.uuid4(),
        name="Buff brick",
        footprint=parcel.geometry,
        floor_count=2,
        height_meters=6.4,
        specifications={},
    )
    parcel.building_id = building.id
    first = values(analyze_snapshot(snapshot([parcel], [building])))
    assert first["building_placement_plot_m2"] > 0
    assert first["building_footprint_m2"] is None and first["gfa_m2"] is None
    parcel.geometry = rectangle(width=0.0006)
    building.footprint = parcel.geometry
    second = values(analyze_snapshot(snapshot([parcel], [building])))
    assert second["building_placement_plot_m2"] > first["building_placement_plot_m2"]
    assert second["building_footprint_m2"] is None and second["gfa_m2"] is None


def test_mixed_footprint_and_native_plot_total_remains_explicitly_incomplete():
    drawn = zone("building", rectangle(x=0.002), floors=3)
    native = zone("building", native_plot_axes=True, pick_place_asset="trial_neighborhood20_campus", floors=3)
    report = analyze_snapshot(snapshot([drawn, native]))
    metrics = values(report)
    assert metrics["gfa_m2"] == pytest.approx(metrics["building_footprint_m2"] * 3, abs=0.02)
    gfa = next(metric for metric in report["metrics"] if metric["key"] == "gfa_m2")
    assert "incomplete" in gfa["label"]
    assert report["method_version"] == "student-review-v3-catalogue-estimates"


def test_park_union_preserves_holes_and_excludes_reference_layers():
    outer = rectangle()
    hole = rectangle(x=0.0002, y=0.0002, width=0.0002, height=0.0002)
    park = Polygon(outer.exterior.coords, [hole.exterior.coords])
    ref = SimpleNamespace(
        id=uuid.uuid4(),
        name="Zoning",
        kind="zoning",
        source_url=None,
        source_filename="zoning.geojson",
        source_crs="EPSG:4326",
        feature_count=1,
        feature_collection={
            "type": "FeatureCollection",
            "features": [{"geometry": mapping(rectangle(width=0.1))}],
        },
    )
    report = analyze_snapshot(snapshot([zone("green_space", park), zone("green_space", park)], references=[ref]))
    single = analyze_snapshot(snapshot([zone("green_space", park)]))
    full = analyze_snapshot(snapshot([zone("green_space", outer)]))
    assert values(report)["park_area_m2"] == values(single)["park_area_m2"]
    assert values(single)["park_area_m2"] < values(full)["park_area_m2"]
    assert values(report)["building_footprint_m2"] == 0


def test_snapshot_staleness_tracks_design_and_reference_data_but_not_visibility():
    building = zone("building", floors=3, visible=True)
    first = snapshot([building])
    building.properties["visible"] = False
    assert digest(first) == digest(snapshot([building]))
    building.properties["floors"] = 4
    assert digest(first) != digest(snapshot([building]))
    assert first["zones"][0]["properties"]["floors"] == 3
    changed = copy.deepcopy(first)
    changed["references"] = [{"data_version": "new"}]
    assert digest(first) != digest(changed)


def test_reference_attributes_are_site_scoped_and_do_not_change_proposal_metrics():
    boundary = zone("site_boundary")
    layer = SimpleNamespace(
        id=uuid.uuid4(),
        name="Zoning",
        kind="zoning",
        source_url="https://city.example/zoning",
        source_filename="zoning.geojson",
        source_crs="EPSG:4326",
        feature_count=2,
        feature_collection={
            "type": "FeatureCollection",
            "features": [
                {
                    "id": "inside",
                    "geometry": mapping(rectangle()),
                    "properties": {"district": "RECORDED-CODE"},
                },
                {
                    "id": "outside",
                    "geometry": mapping(rectangle(x=0.1)),
                    "properties": {"district": "UNRELATED"},
                },
            ],
        },
    )
    plan = snapshot([boundary], references=[layer])
    examples = plan["references"][0]["site_attribute_examples"]
    assert len(examples) == 1 and examples[0]["attributes"]["district"] == "RECORDED-CODE"
    analysis = analyze_snapshot(plan)
    source = next(f for f in analysis["findings"] if f["id"] == "reference-evidence")["sources"][0]
    assert "RECORDED-CODE" in source["excerpt"] and "UNRELATED" not in source["excerpt"]
    assert values(analysis)["proposal_zones"] == 0


def test_building_report_links_unchecked_setbacks_and_parking_to_the_bylaw():
    report = analyze_snapshot(snapshot([zone("site_boundary"), zone("building")]))
    findings = {item["id"]: item for item in report["findings"]}

    for key, division in (("setback-review", 1), ("parking-review", 6)):
        item = findings[key]
        assert item["kind"] == "unresolved_question"
        assert item["observation"].startswith("Not checked.")
        assert any(
            source["url"].endswith(f"?part=3&div={division}") for source in item["sources"]
        )

    park_only = analyze_snapshot(snapshot([zone("site_boundary"), zone("green_space")]))
    assert not {"setback-review", "parking-review"}.intersection(
        item["id"] for item in park_only["findings"]
    )


def test_findings_locate_outside_geometry_without_claiming_legal_conformance():
    outside = zone("building", rectangle(x=0.0009), floors=4)
    report = analyze_snapshot(snapshot([zone("site_boundary"), outside]))
    finding = next(f for f in report["findings"] if f["id"] == "outside-boundary")
    assert finding["location"]["zone_ids"] == [str(outside.id)]
    assert all(f["kind"] != "conformance" for f in report["findings"])
    assert (
        "No replacement district" in next(f for f in report["findings"] if f["id"] == "implementation")["uncertainty"]
    )


def test_policy_leads_preserve_passage_page_and_document_source():
    records = [
        ChunkRecord(
            "chunk1",
            "local-plan",
            "Local area plan",
            "Walking",
            12,
            12,
            "Pedestrian pathways should connect housing to public spaces.",
            "https://city.example/plan.pdf",
        )
    ]
    sources = select_policy_sources(records, {})
    assert sources[0]["page"] == 12
    assert sources[0]["excerpt"] == records[0].text
    finding = next(f for f in analyze_snapshot(snapshot([]), sources)["findings"] if f["id"] == "city-documents")
    assert "does not establish" in finding["uncertainty"]


def test_export_preserves_authors_reasoning_snapshot_and_staleness_without_executing_markup():
    plan = snapshot([zone("residential", floors=3, unit_count=12)])
    plan["project_name"] = "<script>alert(1)</script>"
    analysis = analyze_snapshot(plan)
    analysis["findings"][0]["comparison"] = {
        "group": "proposed_zoning",
        "status": "review",
        "expected": "M-C2 <script>district()</script>",
        "proposed": "Apartment model",
    }
    decision = {
        "choice": "decline",
        "rationale": "Our reason <script>attack()</script>",
        "follow_through": "Discuss access.",
        "author_name": "Student A",
        "author_id": "u1",
        "updated_at": "2026-09-04",
    }
    report = {
        "id": "report-id",
        "project_name": plan["project_name"],
        "plan_version": digest(plan),
        "created_at": "2026-09-04",
        "requested_by_name": "Student B",
        "is_stale": True,
        "analysis": analysis,
        "decisions": {analysis["findings"][0]["id"]: decision},
        "response_revision": 1,
    }
    output = report_html(report, plan, [{"finding_id": analysis["findings"][0]["id"], **decision}])
    assert "Student A" in output and "Student B" in output
    assert "The proposal has changed" in output
    assert "<script>alert(1)</script>" not in output
    assert "<script>attack()</script>" not in output
    assert 'id="plan-snapshot"' in output and 'aria-label="Saved proposal plan"' in output
    assert "Our reason &lt;script&gt;" in output
    assert "Student-proposed zoning" in output and "Apartment model" in output
    assert "<script>district()</script>" not in output


def test_student_cannot_submit_blank_or_automatically_invented_reasoning():
    with pytest.raises(ValidationError):
        StudentDecisionRequest(choice="decline", rationale="  ", expected_revision=0)
    with pytest.raises(ValidationError):
        StudentDecisionRequest(choice="approve", rationale="Yes", expected_revision=0)


def make_row():
    plan = snapshot([zone("building", floors=3)])
    return StudentPlanningReport(
        id=uuid.uuid4(),
        project_id=uuid.uuid4(),
        requested_by=uuid.uuid4(),
        requested_by_name="Student",
        snapshot=plan,
        plan_version=digest(plan),
        analysis=analyze_snapshot(plan),
        decisions={},
        decision_history=[],
        response_revision=0,
        created_at=datetime.now(timezone.utc),
    )


@pytest.mark.parametrize(
    "status,connections,kind",
    [
        ("connected", [{"id": "approach"}], "source_context"),
        ("blocked", [], "unresolved_question"),
        ("unresolved", [], "unresolved_question"),
        ("connected", [], "unresolved_question"),
    ],
)
def test_report_distinguishes_derived_access_from_polygon_distance(status, connections, kind):
    park = zone("green_space", rectangle(x=0.003))
    plan = snapshot([zone("site_boundary", rectangle(width=0.01, height=0.01)), park, zone("road")])
    assert any("nearest drawn" in f["observation"] for f in analyze_snapshot(plan)["findings"])
    plan["park_access_snapshot"] = {
        "parks": [
            {
                "parkZoneId": str(park.id),
                "status": status,
                "connections": connections,
                "reason": "Leave a clear entrance corridor.",
            }
        ]
    }
    result = next(f for f in analyze_snapshot(plan)["findings"] if f["id"] == "park-access-" + str(park.id))
    assert result["kind"] == kind
    assert "Client-derived" in result["basis"]
    assert "not an independent" in result["uncertainty"]
    assert "nearest drawn" not in result["observation"]


def test_route_evidence_is_retained_without_making_report_immediately_stale():
    row = make_row()
    current = copy.deepcopy(row.snapshot)
    row.snapshot["park_access_snapshot"] = {"parks": []}
    row.plan_version = routes._plan_version(row.snapshot)
    assert not routes._view(row, current)["is_stale"]
    current["zones"][0]["properties"]["floors"] = 11
    assert routes._view(row, current)["is_stale"]


def test_export_draws_only_current_connected_approaches_in_report_scope():
    park = zone("green_space")
    plan = snapshot([park, zone("road", rectangle(x=0.002))])
    approach = {"path": [[-114.069, 51.0405], [-114.068, 51.0405]], "widthM": 2.2}
    plan["park_access_snapshot"] = {
        "parks": [
            {"parkZoneId": str(park.id), "status": "connected", "connections": [approach]},
            {"parkZoneId": "outside-report", "status": "connected", "connections": [approach]},
        ]
    }
    assert snapshot_drawing(plan).count("<polyline") == 1
    plan["park_access_snapshot"]["parks"][0]["status"] = "blocked"
    assert "<polyline" not in snapshot_drawing(plan)


@pytest.mark.asyncio
async def test_report_snapshot_rejects_stale_park_route_inventory():
    from tests.test_park_access_provenance import inputs
    from app.schemas.park_access import ParkAccessSnapshot

    _, zones, _, raw = inputs()
    for item in zones:
        item.name = item.zone_type
        item.is_active_boundary = item.zone_type == "site_boundary"
        item.building_id = None
        item.building_ids = []
    project = SimpleNamespace(name="Park review", description="", site_boundary=None)
    db = AsyncMock()
    results = [MagicMock() for _ in range(4)]
    results[0].scalar_one_or_none.return_value = project
    for result, values in zip(results[1:], [zones, [], []]):
        result.scalars.return_value.all.return_value = values
    db.execute.side_effect = results
    raw["sources"][0]["updatedAt"] = "2020-01-01T00:00:00Z"
    with pytest.raises(HTTPException) as error:
        await routes._snapshot(db, uuid.uuid4(), None, ParkAccessSnapshot.model_validate(raw))
    assert error.value.status_code == 409


@pytest.mark.asyncio
async def test_decision_route_persists_decline_with_author_and_rejects_lost_update(
    monkeypatch,
):
    row = make_row()
    db = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = row
    db.execute.return_value = result
    user = SimpleNamespace(id=uuid.uuid4(), full_name="Student Chen", email="chen@example.com")
    permission = AsyncMock()
    monkeypatch.setattr(routes, "check_project_permission", permission)
    monkeypatch.setattr(routes, "_snapshot", AsyncMock(return_value=row.snapshot))
    finding_id = row.analysis["findings"][0]["id"]
    request = StudentDecisionRequest(
        choice="decline",
        rationale="We retain this space for a community garden.",
        expected_revision=0,
    )
    response = await routes.respond_to_finding(row.id, finding_id, request, db, user)
    assert response["decisions"][finding_id]["author_name"] == "Student Chen"
    assert response["response_revision"] == 1
    assert len(row.decision_history) == 1
    assert row.decision_history[0]["choice"] == "decline"
    permission.assert_awaited_with(row.project_id, user, db, required="editor")
    with pytest.raises(HTTPException) as exc:
        await routes.respond_to_finding(row.id, finding_id, request, db, user)
    assert exc.value.status_code == 409
    assert len(row.decision_history) == 1


@pytest.mark.asyncio
async def test_new_report_preserves_old_decisions_and_staleness_is_live(monkeypatch):
    original = make_row()
    original.decisions = {"access": {"rationale": "Original reasoning"}}
    user = SimpleNamespace(id=uuid.uuid4(), full_name="Student", email="s@example.com")
    db = AsyncMock()
    db.add = MagicMock()
    monkeypatch.setattr(routes, "check_project_permission", AsyncMock())
    current = copy.deepcopy(original.snapshot)
    current["zones"][0]["properties"]["floors"] = 9
    monkeypatch.setattr(routes, "_snapshot", AsyncMock(return_value=current))
    monkeypatch.setattr(routes, "_policy_sources", AsyncMock(return_value=[]))
    response = await routes.create_report(original.project_id, routes.StudentReportRequest(), db, user)
    assert response["id"] != str(original.id)
    assert response["decisions"] == {}
    assert original.decisions["access"]["rationale"] == "Original reasoning"
    assert routes._view(original, current)["is_stale"] is True


@pytest.mark.asyncio
async def test_http_routes_require_auth_and_editor_permission(monkeypatch):
    app = FastAPI()
    app.include_router(routes.router, prefix="/api/v1")
    db = AsyncMock()
    app.dependency_overrides[routes.get_db] = lambda: db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get(f"/api/v1/student-reports/project/{uuid.uuid4()}")
        assert response.status_code in {401, 403}
        user = SimpleNamespace(id=uuid.uuid4(), full_name="Viewer", email="v@example.com")
        app.dependency_overrides[routes.require_auth] = lambda: user
        permission = AsyncMock(side_effect=HTTPException(403, "Requires editor permission"))
        monkeypatch.setattr(routes, "check_project_permission", permission)
        response = await client.post(f"/api/v1/student-reports/project/{uuid.uuid4()}", json={})
        assert response.status_code == 403
        assert permission.await_args.kwargs["required"] == "editor"
        db.add.assert_not_called()
