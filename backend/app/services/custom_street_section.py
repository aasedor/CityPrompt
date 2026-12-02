"""Source definition for a project-authored, fixed-width mid-block section."""

import math

CUSTOM_STREET_ID = "custom_street_section_v1"
BAND_TYPES = {
    "setback",
    "sidewalk",
    "boulevard",
    "travel_lane",
    "cycle_track",
    "parking",
    "buffer",
    "median",
    "transit_lane",
    "multi_use_pathway",
}


def valid_custom_street(properties: dict) -> bool:
    if properties.get("_plan_scenario") or properties.get("validation_fixed_fixture"):
        return False
    if any(
        properties.get(k) != CUSTOM_STREET_ID
        for k in ("pick_place_street_section", "road_archetype_id", "road_selected_variant_id")
    ):
        return False
    section = properties.get("custom_street_section")
    if not isinstance(section, dict) or type(section.get("version")) is not int or section["version"] != 1:
        return False
    name, bands = section.get("name"), section.get("bands")
    if (
        not isinstance(name, str)
        or not name.strip()
        or len(name) > 80
        or not isinstance(bands, list)
        or not 1 <= len(bands) <= 40
    ):
        return False
    total = 0.0
    for band in bands:
        if not isinstance(band, dict) or not isinstance(band.get("type"), str) or band["type"] not in BAND_TYPES:
            return False
        width = band.get("width")
        if type(width) not in (int, float) or not 0.1 <= width <= 100:
            return False
        total += width
    target = section.get("rightOfWay")
    if type(properties.get("width")) not in (float, int):
        return False
    return (
        type(target) in (int, float)
        and 0 < target <= 120
        and properties.get("width") == target
        and math.isclose(total, target, abs_tol=1e-7)
    )


def validate_custom_street(zone_type: str, properties: dict | None) -> None:
    props = properties or {}
    if "custom_street_section" not in props and CUSTOM_STREET_ID not in (
        props.get("road_archetype_id"),
        props.get("pick_place_street_section"),
        props.get("road_selected_variant_id"),
    ):
        return
    if zone_type != "road" or not valid_custom_street(props):
        raise ValueError("Custom street bands must fill the right-of-way and use a supported section definition.")
