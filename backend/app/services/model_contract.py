"""Exact authored dimensions; placement plots are not measured floor plates.

Read the same immutable catalogue/revision records as the frontend. An optional
local-trial manifest supplies local-only records without publishing prototypes.
"""

from __future__ import annotations

import json
import math
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA = Path(__file__).resolve().parents[1] / "data"


@lru_cache(maxsize=1)
def _records() -> tuple[dict, ...]:
    result = json.loads((DATA / "native_model_contract.json").read_text(encoding="utf-8"))["records"]
    rows = []
    local_manifest = os.environ.get("CITYPROMPT_LOCAL_MODEL_BINDINGS")
    if local_manifest:
        local = json.loads(Path(local_manifest).read_text(encoding="utf-8"))
        if local.get("local_trial_only") is not True:
            raise ValueError("Local model bindings must retain local trial status")
        rows.extend(row["asset"] for row in local["models"])
    result.extend(
        {
            "asset_id": row["id"],
            "variant_id": row["model"]["variantId"],
            "revision": row["model"]["revision"],
            "dimensions_m": row.get("nativeDimensions"),
            "storeys": row["properties"].get("floor_count", row["properties"].get("floors")),
            "fixed": row.get("storeyProgram", {}).get("mode", "fixed_authored_assembly") == "fixed_authored_assembly",
            "current": True,
        }
        for row in rows
    )
    return tuple(result)


def native_model_facts(properties: dict[str, Any]) -> dict | None:
    if not properties.get("pick_place_asset"):
        return None
    revision = properties.get("pick_place_model_revision")
    variant = properties.get("development_selected_variant_id")
    matches = [
        row
        for row in _records()
        if row["asset_id"] == properties.get("pick_place_asset")
        and (not variant or row["variant_id"] == variant)
        and (row["revision"] == revision if revision else row["current"])
    ]
    if len(matches) != 1:
        return None
    row = matches[0]
    dimensions = row.get("dimensions_m")
    if (
        not isinstance(dimensions, list)
        or len(dimensions) != 3
        or any(
            isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0
            for value in dimensions
        )
    ):
        return None
    override = properties.get("development_height_override_m")
    if override is not None and (
        isinstance(override, bool)
        or not isinstance(override, (int, float))
        or not math.isfinite(override)
        or abs(override - dimensions[2]) > 0.05
    ):
        return None
    return row


def uses_placement_plot(properties: dict[str, Any]) -> bool:
    return bool(
        properties.get("building_geometry_basis") == "placement_plot"
        or properties.get("native_home_plot") is True
        or properties.get("validation_fixed_fixture") is True
        or properties.get("validation_native_url")
        or (properties.get("native_plot_axes") is True and properties.get("pick_place_asset"))
        or native_model_facts(properties)
    )


def fixed_catalogue_model_url(properties: dict[str, Any]) -> str | None:
    """Resolve a complete, immutable picker model from the server's release contract."""
    if properties.get("_plan_scenario") or properties.get("user_generated_source_id"):
        return None
    if not properties.get("development_selected_variant_id") or not properties.get("pick_place_model_revision"):
        return None
    facts = native_model_facts(properties)
    if facts is None or facts.get("fixed") is not True:
        return None
    digest = facts.get("static_model_sha256")
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
        return None
    url = f"/model-revisions/{digest}.glb"
    if properties.get("validation_native_url") not in (None, url):
        return None
    if any(properties.get(key, facts["storeys"]) != facts["storeys"] for key in ("floors", "floor_count")):
        return None
    if properties.get("building_footprint_scale", 1) != 1:
        return None
    for key in ("height", "height_m"):
        value = properties.get(key, facts["dimensions_m"][2])
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isclose(
            value, facts["dimensions_m"][2], abs_tol=0.05,
        ):
            return None
    return url


@lru_cache(maxsize=1)
def _quantity_records() -> tuple[dict, ...]:
    return tuple(json.loads((DATA / "catalogue_dwelling_programmes.json").read_text(encoding="utf-8"))["records"])


def _matched_programme(properties: dict[str, Any]) -> tuple[dict, dict] | None:
    facts = native_model_facts(properties)
    if not facts:
        return None
    if properties.get("floor_count", properties.get("floors", facts["storeys"])) != facts["storeys"]:
        return None
    programme = next(
        (
            row
            for row in _quantity_records()
            if row["variant_id"] == facts["variant_id"] and row["revision"] == facts["revision"]
        ),
        None,
    )
    if not programme:
        return None
    # Some saved allocation shapes use a catalogue variant as a design
    # reference. Description quantities describe a single placed model.
    if programme.get("requires_placement_plot") and properties.get("building_geometry_basis") != "placement_plot":
        return None
    return facts, programme


def catalogue_planning_quantities(properties: dict[str, Any]) -> dict | None:
    """Picker estimates describe an exact native model, independent of its surrounding lot."""
    if not properties.get("pick_place_model_revision") or properties.get("building_footprint_scale", 1) != 1:
        return None
    matched = _matched_programme(properties)
    return matched[1] if matched else None


def catalogue_building_quantities(properties: dict[str, Any]) -> dict | None:
    """Return authored quantities only when the saved configuration qualifies."""
    matched = _matched_programme(properties)
    if not matched:
        return None
    facts, programme = matched
    if programme.get("dwellings") is None and programme.get("gross_floor_area_m2") is None:
        return None
    # A model capable of student edits is still its reviewed native home when
    # saved with this exact revision and native storeys. Future/edited house
    # assemblies receive no programme merely from a shared parent archetype.
    if not facts.get("fixed") and not (
        programme.get("allow_exact_flexible_native_revision") is True
        and properties.get("pick_place_model_revision") == facts["revision"]
    ):
        return None
    return programme


def catalogue_dwellings(properties: dict[str, Any]) -> int | None:
    programme = catalogue_building_quantities(properties)
    return programme.get("dwellings") if programme else None
