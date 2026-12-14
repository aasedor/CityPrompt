"""Whole-project versions: what a version holds and how it is put back.

A version holds the authored design only:
- every site zone, as the same JSON snapshot zone history already uses;
- the project's design metadata (placed details and saved street designs);
- land-use (zoning) study layers.

Compiled buildings, Community 3D output, renders and shares are not stored.
Restoring marks Community 3D stale, the same way zone undo/redo does, and
derived buildings are recompiled when needed.
"""

from __future__ import annotations

import copy
from typing import Any

SNAPSHOT_SCHEMA = 1
# Design state kept in Project.metadata. Renders, address and other keys stay as they are.
VERSIONED_METADATA_KEYS = ("scene_details", "street_designs")
VERSIONED_REFERENCE_KINDS = frozenset({"zoning"})
REFERENCE_LAYER_FIELDS = (
    "name",
    "source_filename",
    "source_crs",
    "source_url",
    "description",
    "kind",
    "feature_collection",
    "feature_count",
    "storage_bytes",
    "bounds",
    "warnings",
    "content_hash",
    "color",
    "opacity",
)
MAX_NAME = 120
MAX_NOTE = 500


def clean_name(value: str | None, fallback: str) -> str:
    name = " ".join((value or "").split())[:MAX_NAME]
    return name or fallback


def clean_note(value: str | None) -> str | None:
    note = (value or "").strip()[:MAX_NOTE]
    return note or None


def reference_layer_record(layer: Any) -> dict:
    return {field: copy.deepcopy(getattr(layer, field)) for field in REFERENCE_LAYER_FIELDS}


def build_snapshot(zone_snapshots: list[dict], metadata: dict | None, reference_layers: list[Any]) -> dict:
    meta = metadata or {}
    return {
        "schema": SNAPSHOT_SCHEMA,
        "zones": copy.deepcopy(zone_snapshots),
        "metadata": {key: copy.deepcopy(meta[key]) for key in VERSIONED_METADATA_KEYS if key in meta},
        "reference_layers": [
            reference_layer_record(layer)
            for layer in reference_layers
            if getattr(layer, "kind", None) in VERSIONED_REFERENCE_KINDS
        ],
    }


def validate_snapshot(snapshot: Any) -> dict:
    if not isinstance(snapshot, dict) or snapshot.get("schema") != SNAPSHOT_SCHEMA:
        raise ValueError("This version was saved in a format this app can't restore.")
    if not isinstance(snapshot.get("zones"), list) or not isinstance(snapshot.get("metadata"), dict):
        raise ValueError("This version is incomplete and can't be restored.")
    if not isinstance(snapshot.get("reference_layers", []), list):
        raise ValueError("This version is incomplete and can't be restored.")
    return snapshot


def restored_metadata(current: dict | None, snapshot_metadata: dict) -> dict:
    """Put back the versioned keys; keep everything else. Placed details get a
    newer revision so open editors reload instead of overwriting the restore."""
    merged = dict(current or {})
    for key in VERSIONED_METADATA_KEYS:
        if key in snapshot_metadata:
            merged[key] = copy.deepcopy(snapshot_metadata[key])
        else:
            merged.pop(key, None)
    current_revision = int(((current or {}).get("scene_details") or {}).get("revision") or 0)
    if isinstance(merged.get("scene_details"), dict):
        saved_revision = int(merged["scene_details"].get("revision") or 0)
        merged["scene_details"] = {**merged["scene_details"], "revision": max(current_revision, saved_revision) + 1}
    elif current_revision:
        merged["scene_details"] = {"version": 1, "revision": current_revision + 1, "benches": []}
    return merged


def restore_order(zone_snapshots: list[dict]) -> list[dict]:
    """Inactive zones first and the active site boundary last, so an active
    boundary is never restored while another one still exists."""
    return sorted(
        zone_snapshots,
        key=lambda zone: bool(zone.get("zone_type") == "site_boundary" and zone.get("is_active_boundary")),
    )


def zones_to_remove(current_zone_ids: list[str], zone_snapshots: list[dict]) -> list[str]:
    keep = {str(zone.get("id")) for zone in zone_snapshots}
    return [zone_id for zone_id in current_zone_ids if str(zone_id) not in keep]


def copied_zone_snapshots(zone_snapshots: list[dict], new_id) -> list[dict]:
    """Zones for a copied project: new ids, no links to the original's compiled buildings."""
    copies = []
    for zone in zone_snapshots:
        item = copy.deepcopy(zone)
        item["id"] = str(new_id())
        item.pop("project_id", None)
        item["building_id"] = None
        item["building_ids"] = None
        copies.append(item)
    return copies


def version_summary(version: Any) -> dict:
    return {
        "id": str(version.id),
        "project_id": str(version.project_id),
        "name": version.name,
        "note": version.note,
        "kind": version.kind,
        "created_by_name": version.created_by_name,
        "zone_count": version.zone_count,
        "created_at": version.created_at.isoformat() if getattr(version, "created_at", None) else None,
    }
