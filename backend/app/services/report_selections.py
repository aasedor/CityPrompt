"""Freeze editor selection context against saved rows, separately from measured quantities."""

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from math import isfinite
from typing import Any

from fastapi import HTTPException

from app.schemas.student_report import PlanningSelection
from app.services.student_report import scoped_zones

_DISTRICT = {"Calgary district examples", "Land-use screening", "Study district screening", "District source"}
_BUILDING = {"Use", "Size", "Building type", "Catalogue category", "Design reference"} | _DISTRICT
_PARK = {
    "Type and drawn area",
    "Drawn park area",
    "Amenities",
    "Planned amenities",
    "Walking connections",
    "Authored access points",
} | _DISTRICT
_STREET = {
    "Road classification",
    "Design type",
    "Right-of-way",
    "Section width",
    "Route length",
    "Drawn placement area",
    "Street features",
    "Base section",
}
_ALLOWED = {
    "building": _BUILDING,
    "residential": _BUILDING,
    "development_area": _BUILDING,
    "green_space": _PARK,
    "road": _STREET,
}


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _traffic(properties: dict, section: int | None) -> list[dict]:
    """Read only the saved scenario for the section that still matches in the editor."""
    data = properties.get("planning_traffic")
    if section is None or not isinstance(data, dict) or data.get("section") != section:
        return []
    kind, amount, green = data.get("kind"), data.get("value"), data.get("green")
    location, period, source = data.get("location"), data.get("period"), data.get("source")
    if not all(isinstance(s, str) and s.strip() for s in [location, period]):
        return []
    if type(amount) not in (int, float) or not isfinite(amount) or amount < 0:
        return []

    # Match the editor's whole-vehicle rounding, including half vehicles.
    def formatted(number: Decimal) -> str:
        return f"{number.to_integral_value(rounding=ROUND_HALF_UP):,}"

    value = Decimal(str(amount))
    if kind == "signal":
        if not amount or type(green) not in (int, float) or not 0 < green <= 100:
            return []
        label = "Estimated approach capacity"
        rate = f"≈ {formatted(value * Decimal(str(green)) / 100)} veh/h"
        detail = {
            "label": "Signal scenario",
            "value": f"{formatted(value)} veh/h of green × {green:g}% effective green",
        }
    else:
        labels = {"study": "Study capacity", "count": "Observed traffic", "daily": "Average weekday traffic"}
        if not isinstance(kind, str) or kind not in labels or not isinstance(source, str) or not source.strip():
            return []
        label = labels[kind]
        rate = f"{formatted(value)} veh/{'day' if kind == 'daily' else 'h'}"
        detail = {"label": "Traffic source and date", "value": source}
    return [{"label": label, "value": f"{rate} · {location} · {period}"}, detail]


def bind_report_selections(cards: list[PlanningSelection], rows: list[Any], snapshot: dict) -> dict[str, list[dict]]:
    """Validate scope, kind and revision. Editor descriptions never supply report totals."""
    current = {str(row.id): row for row in rows}
    scope = {zone["id"] for zone in scoped_zones(snapshot)}
    bound = {}
    for card in cards:
        key = str(card.zone_id)
        row = current.get(key)
        if key in bound or key not in scope or not row or _utc(row.updated_at) != _utc(card.updated_at):
            raise HTTPException(409, "A selected area changed. Refresh the project before requesting a new report.")
        labels = {fact.label for fact in card.facts}
        if len(labels) != len(card.facts) or not labels <= _ALLOWED.get(row.zone_type, set()):
            raise HTTPException(422, "Selection details do not match the saved area type.")
        facts = [fact.model_dump() for fact in card.facts]
        if row.zone_type == "road":
            facts.extend(_traffic(row.properties or {}, card.traffic_section))
        bound[key] = facts
    return bound
