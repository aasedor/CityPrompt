"""Classroom totals must distinguish saved objects, estimates and missing data."""

from types import SimpleNamespace
import uuid

import pytest

from tests.test_student_report import zone, rectangle, snapshot, values
from app.api.v1.student_reports import _plan_version
from app.services.student_report import analyze_snapshot, report_html, report_presentation


def building(**specifications):
    return SimpleNamespace(
        id=uuid.uuid4(),
        name="Model",
        footprint=rectangle(),
        floor_count=2,
        height_meters=6,
        specifications=specifications,
    )


def test_quantities_count_linked_buildings_once_and_keep_ground_out_of_development():
    model = building()
    a, b = zone("building", floor_count=2), zone("building", floor_count=2)
    a.building_id = b.building_id = model.id
    ground = zone("development_area", ground_surface_material="grass")
    report = analyze_snapshot(
        snapshot([zone("site_boundary"), a, b, ground, zone("green_space"), zone("road")], [model])
    )
    result = values(report)
    assert result["building_count"] == 1
    assert result["park_count"] == result["street_count"] == result["ground_surface_count"] == 1
    assert result["development_land_m2"] == 0
    assert result["ground_surface_area_m2"] > 7000
    assert result["gfa_ft2"] == pytest.approx(result["gfa_m2"] * 10.7639104167, abs=0.06)


def test_retail_is_recorded_units_never_an_area_yield_and_incomplete_values_remain_visible():
    plan = snapshot(
        [
            zone("building", development_type="commercial", floor_count=3, retail_unit_count=4),
            zone("building", development_type="mixed_use", floor_count=5),
        ]
    )
    report = analyze_snapshot(plan)
    row = next(m for m in report["metrics"] if m["key"] == "retail_units")
    assert row["value"] == 4
    assert "incomplete" in row["label"].lower()
    assert "1" in row["derivation"] and "unknown" in row["derivation"].lower()
    next(z["properties"] for z in plan["zones"] if "retail_unit_count" in z["properties"]).pop("retail_unit_count")
    assert values(analyze_snapshot(plan))["retail_units"] is None


@pytest.mark.parametrize("invalid", [True, -1, 2.5, "NaN", float("inf")])
def test_invalid_retail_counts_do_not_become_quantities(invalid):
    assert (
        values(
            analyze_snapshot(snapshot([zone("building", development_type="commercial", retail_unit_count=invalid)]))
        )["retail_units"]
        is None
    )


def test_zero_is_valid_and_linked_unit_specs_are_used_once_instead_of_parent_zone_estimates():
    model = building(residential_units=12, retail_units=0)
    a, b = zone("building", development_type="mixed_use", unit_count=99), zone(
        "development_area", development_type="mixed_use"
    )
    a.building_id = b.building_id = model.id
    analysis = analyze_snapshot(snapshot([a, b], [model]))
    result = values(analysis)
    assert result["residential_units"] == 12
    assert result["retail_units"] == 0
    (row,) = analysis["building_schedule"]
    assert row["dwellings"] == {"value": 12, "basis": "Recorded building count"}
    assert row["retail_units"] == {"value": 0, "basis": "Recorded building count"}
    assert "retail_units" in report_presentation(analysis, {})["metric_keys"]


def test_no_geometry_retains_unknown_site_area_and_does_not_claim_zero_floor_area():
    invalid = zone("building", development_type="residential")
    invalid.geometry = None
    result = values(analyze_snapshot(snapshot([invalid])))
    assert result["building_count"] == 1
    assert result["gfa_m2"] is None
    assert result["gfa_ft2"] is None
    assert result["site_area_m2"] is None
    assert result["residential_units"] is None


def test_commercial_legacy_unit_count_does_not_become_housing_and_shared_zone_yield_is_not_repeated():
    a, b = building(), building()
    development = zone("development_area", development_type="residential", unit_count=30)
    development.building_ids = [a.id, b.id]
    plan = snapshot([development, zone("building", development_type="commercial", unit_count=999)], [a, b])
    analysis = analyze_snapshot(plan)
    result = values(analysis)
    assert result["building_count"] == 3
    assert result["residential_units"] == 30
    dwelling_rows = [row for row in analysis["building_schedule"] if "dwellings" in row]
    assert [(row["id"], row["dwellings"]) for row in dwelling_rows] == [
        (str(development.id), {"value": 30, "basis": "Recorded allocation count"}),
    ]


def test_invalid_park_geometry_is_unknown_and_whole_project_details_survive_snapshot():
    park = zone("green_space")
    park.geometry = None
    result = values(analyze_snapshot(snapshot([zone("site_boundary"), park])))
    assert result["park_count"] == 1
    assert result["park_area_m2"] is None
    plan = snapshot([])
    plan["scene_details"] = {
        "benches": [{"id": "bench"}],
        "trees": [],
        "props": [{"id": "person"}, {"id": "bin"}],
        "surfaces": [],
    }
    result = values(analyze_snapshot(plan))
    assert result["detail_benches"] == 1 and result["detail_props"] == 2


def test_a_stale_building_link_on_a_park_does_not_contribute_floor_area():
    leftover_model = building(residential_units=10)
    park = zone("green_space")
    park.building_id = leftover_model.id
    analysis = analyze_snapshot(snapshot([zone("site_boundary"), park], [leftover_model]))

    result = values(analysis)
    assert result["building_count"] == 0
    assert result["residential_units"] == 0
    assert result["gfa_m2"] == 0
    assert analysis["building_schedule"] == []


def test_quantitative_export_has_no_unanswered_student_questions():
    plan = snapshot([zone("residential", floor_count=3)])
    report = dict(
        id="r",
        project_name="Site",
        plan_version="v",
        created_at="today",
        requested_by_name="Student",
        is_stale=False,
        analysis=analyze_snapshot(plan),
        decisions={},
        response_revision=0,
    )
    output = report_html(report, plan, [])
    assert "Student response: not yet recorded" not in output
    assert "Suggested next step:" not in output
    assert "Buildings" in output and "ft²" in output


def test_mixed_catalogue_and_import_report_shows_supported_building_quantities():
    fourplex = zone(
        "building",
        pick_place_asset="validation_reference_charcoal_gable_fourplex_v1",
        development_selected_variant_id="reference_charcoal_gable_fourplex_v1",
        pick_place_model_revision="22538e0683d0ee64995c5c24d20972c9b86ca84fa615ca20fec346a908bb1732",
        floor_count=2,
        building_geometry_basis="placement_plot",
    )
    fourplex.name = "Charcoal Gable Fourplex"
    model, pavilion = building(), building()
    pavilion.floor_count = None
    imported = zone("building", rectangle(x=0.0014, width=0.0001))
    imported.name = "Riverbend test pavilion"
    fourplex.building_id, imported.building_id = model.id, pavilion.id
    plan = snapshot([zone("site_boundary"), fourplex, imported], [model, pavilion])
    analysis = analyze_snapshot(plan)

    totals = values(analysis)
    assert totals["residential_units"] == 4
    assert totals["gfa_m2"] is None and totals["units_per_hectare"] is None
    assert totals["floor_area_ratio"] is None and totals["retail_units"] is None
    assert analysis["building_schedule"] == [
        {
            "id": str(model.id),
            "name": "Charcoal Gable Fourplex",
            "dwellings": {"value": 4, "basis": "Catalogue programme"},
            "floor_area_m2": {"value": 450, "basis": "Catalogue estimate"},
        }
    ]
    assert "Riverbend test pavilion" in analysis["dwelling_count_note"]
    assert "complete the total" in analysis["dwelling_count_note"]

    output = report_html(
        dict(
            id="r",
            project_name="Riverbend",
            plan_version="v",
            created_at="today",
            requested_by_name="Student",
            is_stale=False,
            analysis=analysis,
            decisions={},
            response_revision=0,
        ),
        plan,
        [],
    )
    document = output.partition('<script type="application/json"')[0]
    assert "<h2>Building schedule</h2>" in document
    assert "450 m²" in document and "Catalogue programme" in document
    assert "Review development outside the site" in document
    for unsupported in (
        "Retail units",
        "Floor area ratio",
        "Dwelling density",
        "Unavailable",
        "Parking and loading",
        "Setbacks and parcel coverage",
    ):
        assert unsupported not in document


def test_partial_dwelling_schedule_explains_a_missing_import_alongside_a_range():
    tower = zone(
        "building",
        pick_place_asset="clay_vancouver_balcony_podium_tower",
        development_selected_variant_id="vancouverism_classic",
        pick_place_model_revision="vancouverism-tower-podium-clay-v004",
        floor_count=16,
        building_geometry_basis="placement_plot",
    )
    imported = zone("building")
    imported.name = "Unprogrammed import"
    analysis = analyze_snapshot(snapshot([zone("site_boundary"), tower, imported]))
    assert values(analysis)["residential_units"] is None
    assert "planning_residential_units" not in values(analysis)
    (row,) = analysis["building_schedule"]
    assert row["dwellings"] == {"value": 93, "upper_value": 165, "basis": "Catalogue estimate"}
    assert "Unprogrammed import" in analysis["dwelling_count_note"]


def test_older_export_keeps_supported_measurements_outside_the_new_summary():
    analysis = analyze_snapshot(snapshot([zone("site_boundary"), zone("development_area")]))
    analysis.pop("building_schedule")
    keys = report_presentation(analysis, {})["metric_keys"]
    assert "development_land_m2" in keys
    assert "gfa_m2" not in keys


def test_native_bungalow_programme_resolves_units_and_pending_warning_without_inventing_floor_area():
    props = dict(
        pick_place_asset="trial_postwar_bungalow",
        development_selected_variant_id="bungalow_postwar_ranch",
        development_archetype_id="calgary_inner_city_bungalow",
        pick_place_model_revision="calgary-inner-city-bungalow-clay-v005",
        floor_count=1,
        building_geometry_basis="placement_plot",
        pick_place_automatic_3d=True,
    )
    report = analyze_snapshot(snapshot([zone("building", **props)]))
    result = values(report)
    assert result["residential_units"] == 1
    assert result["retail_units"] == 0
    assert result["gfa_m2"] is None and result["gfa_ft2"] is None
    assert result["detached_plots_pending"] == 0
    assert any(
        "single-home" in source["title"].lower() for finding in report["findings"] for source in finding["sources"]
    )


def test_overview_ratios_use_only_complete_measurements():
    model = building(residential_units=40)
    tower = zone("building", floor_count=2)
    tower.building_id = model.id
    report = analyze_snapshot(snapshot([zone("site_boundary"), tower, zone("green_space")], [model]))
    result = values(report)
    by_key = {m["key"]: m for m in report["metrics"]}
    assert result["site_area_m2"] and result["gfa_m2"]
    assert result["floor_area_ratio"] == pytest.approx(result["gfa_m2"] / result["site_area_m2"], abs=0.01)
    assert result["units_per_hectare"] == pytest.approx(40 / (result["site_area_m2"] / 10_000), abs=0.01)
    assert result["open_space_share"] == pytest.approx(result["park_area_m2"] / result["site_area_m2"] * 100, abs=0.01)
    assert "Gross site, not parcel FAR" in by_key["floor_area_ratio"]["derivation"]


def test_overview_ratios_stay_unknown_without_a_boundary_or_with_partial_floor_area():
    unknown_floors = zone("building", development_type="residential")
    result = values(analyze_snapshot(snapshot([zone("site_boundary"), unknown_floors])))
    assert result["floor_area_ratio"] is None
    assert result["units_per_hectare"] is None
    no_site = values(analyze_snapshot(snapshot([zone("green_space")])))
    assert no_site["open_space_share"] is None and no_site["floor_area_ratio"] is None


def test_native_catalogue_report_combines_four_exact_revisions_without_measuring_their_placement_plots():
    records = [
        ("clay_vancouver_balcony_podium_tower", "vancouverism_classic", "vancouverism-tower-podium-clay-v004", 16),
        ("claude_trial_slab_balcony_tower", "midcentury_concrete_slab", "clay-slab-balcony-tower-clay-v007", 13),
        (
            "claude_student_residence_v004",
            "contemporary_curtainwall_biophilic",
            "clay-student-residence-tower-clay-v004",
            12,
        ),
        (
            "london_crescent_terrace_bath_stone",
            "london-crescent-terrace-bath-stone",
            "crescent-terrace-bath-stone-clay-v006",
            3,
        ),
    ]
    zones = [zone("site_boundary")]
    for asset, variant, revision, floors in records:
        zones.append(
            zone(
                "building",
                pick_place_asset=asset,
                development_selected_variant_id=variant,
                pick_place_model_revision=revision,
                floor_count=floors,
                building_geometry_basis="placement_plot",
            )
        )
    analysis = analyze_snapshot(snapshot(zones))
    metrics = {row["key"]: row for row in analysis["metrics"]}
    assert metrics["planning_gfa_m2"]["value"] == 35704.32
    assert metrics["planning_gfa_ft2"]["value"] == pytest.approx(35704.32 * 10.7639104167, abs=0.01)
    # The slab tower's 48-home assumption belongs only in the planning estimate.
    assert metrics["residential_units"]["value"] == 18
    assert (metrics["planning_residential_units"]["value"], metrics["planning_residential_units"]["upper_value"]) == (
        159,
        231,
    )
    hectares = metrics["site_area_m2"]["value"] / 10000
    assert metrics["planning_units_per_hectare"]["upper_value"] == pytest.approx(231 / hectares, abs=0.01)
    assert metrics["planning_floor_area_ratio"]["value"] == pytest.approx(35704.32 / (hectares * 10000), abs=0.01)
    assert metrics["retail_units"]["value"] is None
    zones[2].properties["building_footprint_scale"] = 1.3
    altered = values(analyze_snapshot(snapshot(zones)))
    assert altered.get("planning_floor_area_ratio") is None


def test_report_contributions_keep_student_titles_and_name_unlabelled_catalogue_placements():
    buildings = []
    for title, catalogue_title in [
        ("My tower", "Catalogue name"),
        ("building", "Manually overridden"),
        (None, "Student residence tower"),
        ("  ", "   "),
        (None, {"unexpected": "object"}),
    ]:
        placement = zone(
            "building",
            pick_place_asset="claude_student_residence_v004",
            development_selected_variant_id="contemporary_curtainwall_biophilic",
            pick_place_model_revision="clay-student-residence-tower-clay-v004",
            floor_count=12,
            building_geometry_basis="placement_plot",
            development_archetype_label=catalogue_title,
        )
        placement.name = title
        buildings.append(placement)
    plan = snapshot([zone("site_boundary"), *buildings])
    metrics = {m["key"]: m for m in analyze_snapshot(plan)["metrics"]}
    contributions = metrics["planning_gfa_m2"]["derivation"]
    assert "My tower (8,350.00)" in contributions
    assert "Student residence tower (8,350.00)" in contributions
    assert contributions.count("building (8,350.00)") == 3
    assert "Catalogue name" not in contributions and "Manually overridden" not in contributions
    assert "Student residence tower (0)" in metrics["planning_residential_units"]["derivation"]
    # The display improvement does not change the saved design or its historical fingerprint.
    archived = {key: value for key, value in plan.items() if key != "zone_display_names"}
    assert _plan_version(plan) == _plan_version(archived)


def test_tallest_building_uses_linked_measured_heights_and_flags_missing_ones():
    tall = building(residential_units=10)
    tall.height_meters = 18.5
    short = building(residential_units=4)
    short.height_meters = None
    a = zone("building", floor_count=5)
    a.building_id = tall.id
    b = zone("building", floor_count=2)
    b.building_id = short.id
    by_key = {m["key"]: m for m in analyze_snapshot(snapshot([zone("site_boundary"), a, b], [tall, short]))["metrics"]}
    assert by_key["tallest_building_m"]["value"] == 18.5
    assert by_key["tallest_building_m"]["label"].endswith("(incomplete)")
    none = {m["key"]: m for m in analyze_snapshot(snapshot([zone("site_boundary")]))["metrics"]}
    assert none["tallest_building_m"]["value"] is None


def test_tallest_building_reads_reviewed_catalogue_and_drawn_heights():
    church = zone(
        "development_area",
        pick_place_asset="validation_timber_sanctuary_church_glazed_gable",
        development_selected_variant_id="timber_sanctuary_church_glazed_gable",
        pick_place_model_revision="da8ad808774d542d9b4f6216f3c9589b40633a6c56222ab05c9863fe6cdd712b",
    )
    drawn = zone("building", floor_count=3, height_m=11.0)
    by_key = {m["key"]: m for m in analyze_snapshot(snapshot([zone("site_boundary"), church, drawn]))["metrics"]}
    assert by_key["tallest_building_m"]["value"] == pytest.approx(17.55, abs=0.01)
    assert by_key["tallest_building_m"]["label"] == "Tallest building"
