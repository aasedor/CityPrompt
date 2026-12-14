from types import SimpleNamespace

from app.api.v1.lego_assembly import _planned_massing_dimensions
from app.services.model_contract import native_model_facts, uses_placement_plot
from app.services.model_contract import catalogue_dwellings

CURRENT = {
    "pick_place_asset": "validation_minimalist_infill_brick_monolith",
    "development_selected_variant_id": "minimalist_infill_brick_monolith",
    "pick_place_model_revision": "97f91c15feddd9c2bf0595f61266aa08fa85cb140f70cd2271ff75d3a33f1de7",
}


def test_unchanged_native_validation_model_resolves_only_the_exact_catalogue_file():
    from app.services.model_contract import fixed_catalogue_model_url

    url = "/validation-assets/brick-v002/buff-brick-infill-clay-v002.glb"
    properties = {
        **CURRENT,
        "validation_fixed_fixture": True,
        "validation_native_url": url,
        "height_m": 10.68,
        "floor_count": 3,
    }
    assert fixed_catalogue_model_url(properties) == url
    for change in (
        {"validation_native_url": "/other.glb"},
        {"validation_fixed_fixture": False},
        {"pick_place_model_revision": "other"},
        {"development_selected_variant_id": "other"},
        {"floors": 4},
        {"height": 11},
        {"building_footprint_scale": 1.2},
        {"_plan_scenario": "A"},
    ):
        assert fixed_catalogue_model_url({**properties, **change}) is None


def test_saved_teaching_model_has_only_its_authored_count_without_inventing_area_or_storeys():
    from app.services.model_contract import catalogue_planning_quantities

    model = {
        "pick_place_asset": "local_teaching_delivery_timber_atrium",
        "development_selected_variant_id": "eightplex_timber_atrium_authored",
        "pick_place_model_revision": "timber-atrium-41-exact-v002",
        "building_geometry_basis": "placement_plot",
    }
    assert catalogue_dwellings(model) == 8
    assert catalogue_planning_quantities(model).get("estimated_gross_floor_area_m2") is None
    assert catalogue_dwellings({**model, "floor_count": 3}) is None
    assert catalogue_dwellings({**model, "pick_place_model_revision": "unverified"}) is None


def test_unchanged_native_levels_remain_eligible_in_older_fixed_placements():
    from app.services.model_contract import catalogue_planning_quantities

    for variant, revision, original, corrected, homes in (
        (
            "contemporary_townhouse_timber_screen",
            "c7a40074d68f8e0d7429caa553ba767723192e8d0b1d7e54bc4db3cdb2ee2ab5",
            2,
            5,
            1,
        ),
        (
            "rndsqr_midrise_terraced_garden",
            "927bb882aad323702146db98c9095a4f798f101384c5af15901ff712724a0d47",
            3,
            4,
            18,
        ),
    ):
        props = {
            "pick_place_asset": f"validation_{variant}",
            "development_selected_variant_id": variant,
            "pick_place_model_revision": revision,
            "building_geometry_basis": "placement_plot",
            "floors": original,
            "floor_count": original,
        }
        assert native_model_facts(props)["storeys"] == corrected
        assert catalogue_dwellings(props) == homes
        assert catalogue_planning_quantities({**props, "floor_count": corrected}) == catalogue_planning_quantities(
            props
        )
        assert catalogue_dwellings({**props, "floor_count": 7}) is None
        assert catalogue_dwellings({**props, "development_height_override_m": 25}) is None
        assert catalogue_dwellings({**props, "pick_place_model_revision": "unknown"}) is None


def test_corrected_fixed_floor_plates_match_old_and_new_saved_placements():
    from app.services.model_contract import catalogue_planning_quantities

    for variant, revision, old, current, area in (
        (
            "minimalist_infill_brick_monolith",
            "97f91c15feddd9c2bf0595f61266aa08fa85cb140f70cd2271ff75d3a33f1de7",
            2,
            3,
            750,
        ),
        ("cast_iron_italianate", "29ed79811ff9f9e89ce975a105835e8d425d33730fd0de187d85d034426a3e6f", 5, 3, 1872),
        ("beltline_brick_modern", "81d39f92f9f85aa769598bdcfbfe989a628ed52fd1e6da8c27660b6cbec66618", 4, 5, 4302.36),
    ):
        props = {
            "pick_place_asset": f"validation_{variant}",
            "development_selected_variant_id": variant,
            "pick_place_model_revision": revision,
            "building_geometry_basis": "placement_plot",
            "floors": old,
            "floor_count": old,
        }
        assert native_model_facts(props)["storeys"] == current
        programme = catalogue_planning_quantities(props)
        assert programme == catalogue_planning_quantities({**props, "floors": current, "floor_count": current})
        assert programme.get("gross_floor_area_m2", programme.get("estimated_gross_floor_area_m2")) == area
        assert catalogue_planning_quantities({**props, "floor_count": 7, "floors": 7}) is None
        assert catalogue_planning_quantities({**props, "pick_place_model_revision": "unknown"}) is None
        assert catalogue_planning_quantities({**props, "development_height_override_m": 24}) is None


def test_reviewed_native_bungalow_has_one_dwelling_without_approving_edited_or_imported_models():
    props = {
        "pick_place_asset": "trial_postwar_bungalow",
        "development_selected_variant_id": "bungalow_postwar_ranch",
        "pick_place_model_revision": "calgary-inner-city-bungalow-clay-v005",
        "floor_count": 1,
    }
    assert catalogue_dwellings(props) == 1
    assert catalogue_dwellings({**props, "floor_count": 2}) is None
    assert (
        catalogue_dwellings({**props, "pick_place_model_revision": "calgary-inner-city-bungalow-two-storey-v001"})
        is None
    )
    assert catalogue_dwellings({**props, "development_height_override_m": 12}) is None
    assert catalogue_dwellings({k: v for k, v in props.items() if k != "pick_place_model_revision"}) is None
    assert catalogue_dwellings({"imported_model_id": "a-home.glb", "floor_count": 1}) is None


def test_catalogue_programme_requires_unchanged_height_storeys_and_revision():
    from app.services.model_contract import _records

    row = next(row for row in _records() if row["variant_id"] == "affordable_aspen_original" and row["current"])
    properties = {
        "pick_place_asset": row["asset_id"],
        "development_selected_variant_id": row["variant_id"],
        "pick_place_model_revision": row["revision"],
        "floor_count": row["storeys"],
    }
    assert catalogue_dwellings(properties) == 12
    assert catalogue_dwellings({**properties, "floor_count": row["storeys"] + 1}) is None
    assert catalogue_dwellings({**properties, "development_height_override_m": 100}) is None
    assert catalogue_dwellings({**properties, "pick_place_model_revision": "unreviewed"}) is None


def test_exact_model_overrules_generic_height_without_rewriting_zone():
    properties = {**CURRENT, "height": 30, "floors": 2}
    floors, height = _planned_massing_dimensions(SimpleNamespace(properties=properties))
    assert floors == 3 and height == 10.68
    assert properties["floors"] == 2
    assert properties["height"] == 30
    assert uses_placement_plot(properties)


def test_saved_revision_and_unknown_revision_are_distinct():
    old = {**CURRENT, "pick_place_model_revision": "3c7ab81c4db3c2a67ec280788ff84008da0cbd20a16129feba75dffcfcd0d4a6"}
    assert native_model_facts(old)["dimensions_m"][2] == 10.479999542236328
    assert native_model_facts({**CURRENT, "pick_place_model_revision": "missing"}) is None
    assert (
        native_model_facts({k: v for k, v in CURRENT.items() if k != "pick_place_model_revision"})["revision"]
        == CURRENT["pick_place_model_revision"]
    )


def test_explicit_procedural_height_is_preserved():
    zone = SimpleNamespace(properties={**CURRENT, "development_height_override_m": 20, "height_m": 20, "floors": 4})
    assert native_model_facts(zone.properties) is None
    assert _planned_massing_dimensions(zone) == (4, 20)


def test_invalid_measurement_binding_is_unavailable_instead_of_crashing(monkeypatch):
    from app.services import model_contract

    monkeypatch.setattr(
        model_contract,
        "_records",
        lambda: (
            {
                "asset_id": CURRENT["pick_place_asset"],
                "variant_id": CURRENT["development_selected_variant_id"],
                "revision": CURRENT["pick_place_model_revision"],
                "dimensions_m": None,
                "current": True,
            },
        ),
    )
    assert native_model_facts({**CURRENT, "development_height_override_m": 30}) is None
