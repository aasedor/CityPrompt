from copy import deepcopy

import pytest
from shapely.geometry import box

from app.services.custom_street_section import CUSTOM_STREET_ID, validate_custom_street
from app.services.public_realm_lego import public_realm_fallback_marker
from app.services.residual_landscape import community_3d_source_hash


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
            "bands": [{"type": "cycle_track", "width": 2}, {"type": "sidewalk", "width": 3}],
        },
    }


def test_same_width_edit_changes_compiled_identity():
    props = custom_properties()
    validate_custom_street("road", props)
    marker = public_realm_fallback_marker("road", props)
    assert marker and marker["generator"] == "street_section"
    changed = deepcopy(props)
    changed["custom_street_section"]["bands"].reverse()
    shape = box(-114.1, 51, -114.09, 51.0001)
    assert community_3d_source_hash("road", shape, props) != community_3d_source_hash("road", shape, changed)


@pytest.mark.parametrize("width", [True, 0, 6, float("nan")])
def test_malformed_section_cannot_claim_a_compiled_street(width):
    props = custom_properties()
    props["custom_street_section"]["bands"][0]["width"] = width
    assert public_realm_fallback_marker("road", props) is None
    with pytest.raises(ValueError):
        validate_custom_street("road", props)
