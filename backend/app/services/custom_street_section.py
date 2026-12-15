"""Source definition for a project-authored, fixed-width mid-block section."""

import math
import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def _detail_ids():
    data = Path(__file__).resolve().parents[1] / "data"
    models = json.loads((data / "project_detail_models.json").read_text())
    ids = {"timber-bench", *models["trees"], *models["props"]}
    ids = {key for key in ids if not key.startswith("curb_bulb_")}
    for street in json.loads((data / "nativeStreetPilots.json").read_text()):
        ids.update("kit:" + model["sha256"] for model in street["modules"].values())
    return ids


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
        for k in (
            "pick_place_street_section",
            "road_archetype_id",
            "road_selected_variant_id",
        )
    ):
        return False
    section = properties.get("custom_street_section")
    if (
        not isinstance(section, dict)
        or properties.get("width") != section.get("rightOfWay")
        or type(properties.get("width")) not in (float, int)
    ):
        return False
    return valid_section_document(section)


def valid_section_document(section: dict, *, draft=False) -> bool:
    if not isinstance(section, dict) or type(section.get("version")) is not int or section["version"] != 1:
        return False
    target = section.get("rightOfWay")
    if (
        not _number(target, 0.1, 120)
        or not _name(section.get("name"))
        or not _bands(section.get("bands"), target, draft=draft)
    ):
        return False
    existing = section.get("existing")
    if existing is not None and (
        not isinstance(existing, dict)
        or not _name(existing.get("name"))
        or not _number(existing.get("rightOfWay"), 0.1, 120)
        or not _bands(existing.get("bands"), existing["rightOfWay"])
    ):
        return False
    stations, locks = section.get("stations", []), section.get("locks", [])
    if not isinstance(stations, list) or len(stations) > 12 or not isinstance(locks, list) or len(locks) > 42:
        return False
    previous = 0
    for station in stations:
        if not isinstance(station, dict) or not _number(station.get("at"), 0.001, 99.999):
            return False
        if station["at"] <= previous or not _bands(station.get("bands"), target, draft=draft):
            return False
        previous = station["at"]
    for lock in locks:
        if (
            not isinstance(lock, dict)
            or lock.get("kind") not in ("curb", "property", "centreline")
            or not _number(lock.get("metres"), 0, target)
        ):
            return False
        pos, kind = lock["metres"], lock["kind"]
        if kind == "property":
            if not math.isclose(pos, target, abs_tol=1e-7):
                return False
        else:
            if kind == "centreline" and not math.isclose(pos, target / 2, abs_tol=0.005):
                return False
            for item in [section, *stations]:
                cumulative = 0
                for band in item["bands"]:
                    cumulative += band["width"]
                    if abs(cumulative - pos) < 0.005:
                        break
                else:
                    return False
    return True


def _number(value, minimum, maximum):
    return type(value) in (int, float) and minimum <= value <= maximum


def _name(value):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= 80


def _valid_placement(value):
    return (
        isinstance(value, dict)
        and _name(value.get("key"))
        and (_number(value.get("spacing"), 0, 0) or _number(value.get("spacing"), 1, 500))
    )


def _bands(bands, width, *, draft=False):
    if not isinstance(bands, list) or not (0 if draft else 1) <= len(bands) <= 40:
        return False
    for band in bands:
        if not isinstance(band, dict) or not isinstance(band.get("type"), str) or band["type"] not in BAND_TYPES:
            return False
        if not _number(band.get("width"), 0.1, 100):
            return False
        if "figureId" in band and (not isinstance(band["figureId"], str) or band["figureId"] not in _detail_ids()):
            return False
        if "hideFigure" in band and (
            not isinstance(band["hideFigure"], bool) or (band["hideFigure"] and "figureId" in band)
        ):
            return False
        if "fixturePlacement" in band and not _valid_placement(band["fixturePlacement"]):
            return False
        details = band.get("details", [])
        if (
            not isinstance(details, list)
            or len(details) > 12
            or any(
                not isinstance(item, dict)
                or not isinstance(item.get("id"), str)
                or item["id"] not in _detail_ids()
                or not _number(item.get("position"), 0, 1)
                or ("placement" in item and not _valid_placement(item["placement"]))
                for item in details
            )
        ):
            return False
        if "finish" in band and band["finish"] not in ("asphalt", "concrete", "clay_pavers", "stone_pavers"):
            return False
        if "direction" in band and (
            band["type"] not in ("cycle_track", "travel_lane", "transit_lane", "multi_use_pathway")
            or band["direction"] not in ("forward", "reverse", "both")
        ):
            return False
        if "turn" in band and (band["type"] != "travel_lane" or type(band["turn"]) is not bool):
            return False
        if "raised" in band and type(band["raised"]) is not bool:
            return False
        if "fixture" in band and band["fixture"] not in (
            "bench",
            "shelter",
            "aspen",
            "grass",
            "bearberry",
        ):
            return False
        if "fixtureOffset" in band and not _number(band["fixtureOffset"], -120, 120):
            return False
    return draft or math.isclose(sum(b["width"] for b in bands), width, abs_tol=1e-7)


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


class StreetDesignConflict(ValueError):
    """Another revision was committed since this editor opened the design."""


def save_design_revision(records: dict, key: str, revision: int, design: dict) -> dict:
    current = records.get(key)
    if current and current["design"] == design:
        return current
    previous = current["revision"] if current else 0
    if revision != previous:
        raise StreetDesignConflict("This design has newer changes. Reopen it or save a copy.")
    return {"id": key, "revision": previous + 1, "design": design}
