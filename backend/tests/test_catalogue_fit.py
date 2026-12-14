"""Exercise real catalogue dimensions and the same locked assembly solver used by Community 3D."""

import json
from pathlib import Path

import pytest

from app.services.catalogue_fit import AUTHORED, RULES, saved_fit, validate_fit
from app.services.lego_assembly import (
    AssemblyPlanningError,
    AssemblyRequest,
    ModuleDescriptor,
    plan_vertical_assembly,
)
from app.services.model_contract import (
    fixed_catalogue_model_url,
    catalogue_building_quantities,
    catalogue_planning_quantities,
    native_model_facts,
)
from app.services.student_report import analyze_snapshot
from tests.test_student_report import zone, snapshot, values


def properties(row, floors, width=1, depth=1):
    height = row["height"] + row["pitch"] * (floors - row["native"])
    return dict(
        pick_place_asset=row["asset"],
        development_selected_variant_id=row["variant"],
        pick_place_model_revision=row["revision"],
        floors=floors,
        floor_count=floors,
        height=height,
        height_m=height,
        building_geometry_basis="placement_plot",
        native_plot_axes=True,
        building_fit=dict(version=1, width=width, depth=depth),
    )


@pytest.mark.parametrize(
    "r", [r for r in RULES if r.get("fixedHomes")], ids=lambda r: r["asset"]
)
def test_fitted_rows_retain_the_modelled_homes_in_the_report(r):
    original = properties(r, r["native"])
    original.pop("building_fit")
    homes = catalogue_building_quantities(original)["dwellings"]
    assert homes > 1
    areas = []
    for scale in (0.75, 1.25):
        p = properties(r, r["native"], scale, scale)
        assert catalogue_building_quantities(p)["dwellings"] == homes
        plan = catalogue_planning_quantities(p)
        assert plan["dwellings"] == homes
        assert "estimated_dwellings_range" not in plan
        areas.append(plan["estimated_gross_floor_area_m2"])
    assert areas[0] < areas[1]


@pytest.mark.parametrize("scale", (0.75, 0.875, 1, 1.125, 1.25))
def test_shortened_mill_loses_both_stone_projections(scale):
    rule = next(r for r in RULES if r["variant"] == "industrial_brick_original_mill")
    short = saved_fit(properties(rule, 3, 1, scale))
    tall = saved_fit(properties(rule, 4, 1, scale))
    assert short.dimensions("model")[1] == pytest.approx(22.56 + 22 * (scale - 1))
    assert tall.dimensions("model")[1] == pytest.approx(22.68 + 22 * (scale - 1))
    assert short.dimensions("plot") == tall.dimensions("plot")


def test_rules_match_editor():
    path = Path(__file__).parents[2] / "frontend/src/data/catalogueFits.json"
    assert json.loads(path.read_text()) == RULES
    assert len({r["revision"] for r in RULES}) == len(RULES)
    assert (
        json.loads(path.with_name("catalogueStoreyEstimates.json").read_text())
        == AUTHORED
    )


@pytest.mark.parametrize("r", RULES, ids=lambda r: r["asset"])
def test_size_and_height_in_locked_plan(r):
    p = properties(r, r["max"], 1.25 if r["width"] else 1, 0.75 if r["depth"] else 1)
    fit = saved_fit(p)
    w, d = fit.dimensions("plot")
    ring = [(0, 0), (w / 111320, 0), (w / 111320, d / 111320), (0, d / 111320)]
    validate_fit("building", p, ring)
    with pytest.raises(ValueError):
        validate_fit("building", p, [(x / 2, y) for x, y in ring])
    assert native_model_facts(p)["dimensions_m"][2] == pytest.approx(fit.height)
    assert catalogue_planning_quantities(p)["estimated_gross_floor_area_m2"] > 0
    if r.get("staticUrl"):
        url = r["staticUrl"]
        p.update(validation_fixed_fixture=True, validation_native_url=url)
        assert fixed_catalogue_model_url(p) == url
        assert not fixed_catalogue_model_url(
            {**p, "validation_native_url": "/mismatch.glb"}
        )
        return
    variant = r["variant"]
    model = ModuleDescriptor(
        "1",
        variant,
        f'/api/v1/files/library/rlasm-architectural-clay/{r["revision"]}.glb',
        "native-clay",
        "assembled",
        r["modelWidth"],
        r["modelDepth"],
        r["height"],
        (variant,),
        (),
        native_floors=r["native"],
        delivery_format="architectural_clay",
        source_variant_id=variant,
        generation_archetype_id=variant,
        model_revision=r["revision"],
        min_floors=r["native"],
        max_floors=r["native"],
    )
    request = AssemblyRequest(
        w,
        d,
        fit.floors,
        archetype_id=variant,
        model_revision=r["revision"],
        building_fit=p["building_fit"],
        footprint_local_m=(
            (-w / 2, -d / 2),
            (w / 2, -d / 2),
            (w / 2, d / 2),
            (-w / 2, d / 2),
        ),
    )
    plan = plan_vertical_assembly([model], request)
    assert plan["assembled_height_m"] == pytest.approx(fit.height, abs=0.001)
    assert len(plan["instances"]) == 1
    assert plan["instances"][0]["scale"] == [1, 1, 1]
    assert plan["instances"][0]["model_url"] == model.model_url
    p["building_fit"]["width"] = 1.26
    assert not catalogue_planning_quantities(p)
    with pytest.raises(AssemblyPlanningError):
        plan_vertical_assembly([model], request)


def test_resized_apartments_estimated_once_and_house_stays_one_dwelling():
    aspen = next(r for r in RULES if r["key"] == "aspen")
    p = properties(aspen, 6, 1.25, 0.75)
    assert catalogue_building_quantities(p) is None
    assert catalogue_planning_quantities(p)["estimated_dwellings_range"] == [23, 23]
    report = values(
        analyze_snapshot(snapshot([zone("site_boundary"), zone("building", **p)]))
    )
    assert report["planning_gfa_m2"] == 1755
    assert report["planning_residential_units"] == 23
    assert report["tallest_building_m"] == pytest.approx(20.35)
    recorded = zone("building", **p, unit_count=17, gross_floor_area_m2=1312)
    totals = values(analyze_snapshot(snapshot([zone("site_boundary"), recorded])))
    assert totals["residential_units"] == 17
    assert totals["gfa_m2"] == 1312
    timber = next(r for r in RULES if r["key"] == "timber")
    townhouse = properties(timber, 6, 1.25, 1.25)
    assert catalogue_building_quantities(townhouse)["dwellings"] == 1
    assert (
        catalogue_planning_quantities(townhouse)["estimated_gross_floor_area_m2"]
        == 1918
    )
    for bad in (
        dict(height_m=1),
        dict(floors=4),
        dict(pick_place_model_revision="stale"),
        dict(native_home_plot=True),
    ):
        assert catalogue_planning_quantities({**townhouse, **bad}) is None


@pytest.mark.parametrize("row", AUTHORED, ids=lambda row: row["asset"])
def test_authored_estimates_require_consistent_programme_and_height(row):
    n = row["max"] if row["max"] != row["native"] else row["min"]
    p = properties(row, n)
    p.pop("building_fit")
    p["development_height_override_m"] = p["height_m"]
    q = catalogue_planning_quantities(p)
    assert q["estimated_gross_floor_area_m2"] > 0
    assert not catalogue_planning_quantities({**p, "height_m": 20.123})
    if row["native"] <= 2:
        assert catalogue_building_quantities(p) == {"dwellings": 1}
    else:
        assert catalogue_building_quantities(p) is None
    if row["variant"] == "vancouverism_classic":
        assert q["estimated_gross_floor_area_m2"] == 35572
        assert q["estimated_dwellings_range"] == [265, 470]
    if row["supported"]:
        p["floors"] = p["floor_count"] = row["min"] + 1
        p["height"] = p["height_m"] = p["development_height_override_m"] = row[
            "height"
        ] + row["pitch"] * (p["floors"] - row["native"])
        assert not catalogue_planning_quantities(p)
