from copy import deepcopy

import pytest
from shapely.geometry import box

from app.services.custom_street_section import CUSTOM_STREET_ID, validate_custom_street
from app.services.public_realm_lego import (
    public_realm_fallback_identity,
    public_realm_fallback_marker,
)
from app.services.residual_landscape import (
    community_3d_representation_hash,
    community_3d_source_hash,
)


def custom_properties():
    return {
        "road_archetype_id": CUSTOM_STREET_ID,
        "road_selected_variant_id": CUSTOM_STREET_ID,
        "pick_place_street_section": CUSTOM_STREET_ID,
        "width": 5,
        "custom_street_section": {
            "version": 1,
            "name": "Studio street",
            "rightOfWay": 5,
            "bands": [
                {"type": "cycle_track", "width": 2},
                {"type": "sidewalk", "width": 3},
            ],
        },
    }


def test_deleted_illustration_persists_without_removing_the_band():
    props = custom_properties()
    band = props["custom_street_section"]["bands"][0]
    band["hideFigure"] = True
    validate_custom_street("road", props)
    assert band["hideFigure"] and band["width"] == 2
    band["hideFigure"] = "yes"
    with pytest.raises(ValueError):
        validate_custom_street("road", props)


def test_same_width_edit_changes_compiled_identity():
    props = custom_properties()
    validate_custom_street("road", props)
    marker = public_realm_fallback_marker("road", props)
    assert marker and marker["generator"] == "street_section"
    changed = deepcopy(props)
    changed["custom_street_section"]["bands"].reverse()
    shape = box(-114.1, 51, -114.09, 51.0001)
    assert community_3d_source_hash("road", shape, props) != community_3d_source_hash("road", shape, changed)


def test_compiled_marker_accepts_only_the_exact_custom_street_identity():
    props = custom_properties()
    marker = public_realm_fallback_marker("road", props)
    assert marker is not None
    assert public_realm_fallback_identity(marker) == marker
    assert public_realm_fallback_identity({**marker, "variant_id": "unknown"}) is None
    source_hash = community_3d_source_hash("road", box(-114.1, 51, -114.09, 51.0001), props)
    assert community_3d_representation_hash(
        kind="street",
        generator="street_section",
        source_hash=source_hash,
        public_realm_fallback=marker,
    )


@pytest.mark.parametrize("width", [True, 0, 6, float("nan")])
def test_malformed_section_cannot_claim_a_compiled_street(width):
    props = custom_properties()
    props["custom_street_section"]["bands"][0]["width"] = width
    assert public_realm_fallback_marker("road", props) is None
    with pytest.raises(ValueError):
        validate_custom_street("road", props)


def test_station_fit_and_locked_curb_checked_on_save():
    props = custom_properties()
    section = props["custom_street_section"]
    section["locks"] = [{"kind": "curb", "metres": 2}]
    section["stations"] = [{"at": 40, "bands": deepcopy(section["bands"])}]
    section["stations"][0]["bands"][1].update(fixture="shelter", fixtureOffset=0.3)
    validate_custom_street("road", props)
    section["stations"][0]["bands"][0]["width"] = 2.5
    section["stations"][0]["bands"][1]["width"] = 2.5
    with pytest.raises(ValueError):
        validate_custom_street("road", props)


def test_draft_can_be_reopened_before_the_width_is_allocated():
    from app.services.custom_street_section import valid_section_document

    section = custom_properties()["custom_street_section"]
    section["bands"].pop()
    assert valid_section_document(section, draft=True)
    assert not valid_section_document(section)
    section["bands"] = []
    assert valid_section_document(section, draft=True)
    section["bands"] = [{"type": "sidewalk", "width": -1}]
    assert not valid_section_document(section, draft=True)


def test_project_design_save_retry_and_edit_conflict():
    from app.services.custom_street_section import (
        save_design_revision,
        StreetDesignConflict,
    )

    design = custom_properties()["custom_street_section"]
    first = save_design_revision({}, "a", 0, design)
    assert first["revision"] == 1
    assert save_design_revision({"a": first}, "a", 0, design) is first
    modified = {**design, "name": "Revised"}
    assert save_design_revision({"a": first}, "a", 1, modified)["revision"] == 2
    with pytest.raises(StreetDesignConflict):
        save_design_revision({"a": first}, "a", 0, modified)


def test_catalogue_furnishings_use_known_ids_and_normalized_drop_positions():
    section = custom_properties()
    band = section["custom_street_section"]["bands"][1]
    band["details"] = [{"id": "bike-rack-three-stall", "position": 0.75}]
    validate_custom_street("road", section)
    for invalid in [
        [{"id": "/unregistered.glb", "position": 0.5}],
        [{"id": "bike-rack-three-stall", "position": 1.1}],
        [{"id": "bike-rack-three-stall", "position": 0.5}] * 13,
    ]:
        band["details"] = invalid
        with pytest.raises(ValueError):
            validate_custom_street("road", section)


@pytest.mark.parametrize("spacing, valid", [(0, True), (10, True), (-1, False), (0.5, False), (501, False)])
def test_furnishing_spacing_survives_project_validation(spacing, valid):
    props = custom_properties()
    band = props["custom_street_section"]["bands"][1]
    band["details"] = [{"id": "detail-bus-shelter", "position": 0.7, "placement": {"key": "stop", "spacing": spacing}}]
    if valid:
        validate_custom_street("road", props)
    else:
        with pytest.raises(ValueError):
            validate_custom_street("road", props)
