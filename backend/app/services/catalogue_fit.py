"""Verified, per-revision changes to authored models. No arbitrary mesh scaling."""

import json
import math
from dataclasses import dataclass
from pathlib import Path

RULES = json.loads(
    (Path(__file__).parents[1] / "data/catalogueFits.json").read_text(encoding="utf8")
)
AUTHORED = json.loads(
    (Path(__file__).parents[1] / "data/catalogueStoreyEstimates.json").read_text(
        encoding="utf8"
    )
)
SCALES = (0.75, 0.875, 1, 1.125, 1.25)


@dataclass(frozen=True)
class DesignFit:
    rule: dict
    width: float
    depth: float
    floors: int

    @property
    def height(self):
        return (
            self.rule["height"]
            + (self.floors - self.rule["native"]) * self.rule["pitch"]
        )

    def dimensions(self, prefix):
        r = self.rule
        # The tower overhang extends beyond the podium at minimum depth.
        clearance = 0.24 if r["key"] == "condo" and self.depth == 0.75 else 0
        width = r[prefix + "Width"] + r["width"] * (self.width - 1)
        depth = r[prefix + "Depth"] + r["depth"] * (self.depth - 1) + clearance
        if prefix == "plot":
            return math.ceil(width * 10 - 1e-6) / 10, math.ceil(depth * 10 - 1e-6) / 10
        # Removing the mill's first repeat also removes the projecting stone
        # trim on both facades. The saved plot keeps its original clearance.
        if r["revision"] == "clay-arched-mill-mixed-use-clay-v005" and self.floors == 3:
            depth -= 0.12
        return width, depth

    def quantities(self, base):
        r = self.rule
        factor = self.width * self.depth
        extra = self.floors - r["native"]
        result = {"variant_id": r["variant"], "revision": r["revision"]}
        area = base.get("gross_floor_area_m2") or base.get(
            "estimated_gross_floor_area_m2"
        )
        if area:
            plate = {
                "brick_podium_glass_tower": 35 * 26,
                "vancouverism_classic": 32 * 26,
                "contemporary_townhouse_timber_screen": 12.8 * 17,
            }.get(r["variant"], area / r["native"])
            result["estimated_gross_floor_area_m2"] = math.floor(
                (area + extra * plate) * factor + 0.5
            )
        homes = base.get("dwellings")
        bounds = base.get("estimated_dwellings_range") or (
            [homes, homes] if homes is not None else None
        )
        if homes == 1 or (homes and r.get("fixedHomes")):
            result["dwellings"] = homes
        elif bounds and tuple(bounds) == (1, 1):
            result["estimated_dwellings_range"] = [1, 1]
        elif bounds:
            ratio = factor * (self.floors - r["podium"]) / (r["native"] - r["podium"])
            result["estimated_dwellings_range"] = [
                max(1, math.floor(n * ratio + 0.5)) if n else 0 for n in bounds
            ]
        return result


def authored_estimate(p):
    """Only the existing discrete height programmes can reuse a source estimate."""
    r = next(
        (
            r
            for r in AUTHORED
            if p.get("pick_place_asset") == r["asset"]
            and p.get("development_selected_variant_id") == r["variant"]
            and p.get("pick_place_model_revision") == r["revision"]
        ),
        None,
    )
    n = p.get("floor_count")
    if (
        not r
        or p.get("building_fit") is not None
        or p.get("native_home_plot")
        or p.get("building_geometry_basis") != "placement_plot"
        or p.get("building_footprint_scale", 1) != 1
        or type(n) is not int
        or n != p.get("floors")
        or n == r["native"]
        or not r["min"] <= n <= r["max"]
        or (r["supported"] and n not in r["supported"])
    ):
        return None
    fit = DesignFit(r, 1, 1, n)
    if all(
        type(p.get(k)) in (int, float) and abs(p[k] - fit.height) < 0.05
        for k in ("height", "height_m", "development_height_override_m")
    ):
        return fit
    return None


def resolve_fit(data, variant, revision, floors):
    rule = next(
        (r for r in RULES if r["variant"] == variant and r["revision"] == revision),
        None,
    )
    if (
        not rule
        or not isinstance(data, dict)
        or type(data.get("version")) is not int
        or data["version"] != 1
    ):
        raise ValueError("No size programme for this exact model revision.")
    if type(floors) is not int or not rule["min"] <= floors <= rule["max"]:
        raise ValueError("Choose a supported number of storeys for this model.")
    for axis in ("width", "depth"):
        scale = data.get(axis)
        if (
            type(scale) not in (int, float)
            or scale not in SCALES
            or (not rule[axis] and scale != 1)
        ):
            raise ValueError("Unsupported building dimensions.")
    return DesignFit(rule, data["width"], data["depth"], floors)


def saved_fit(p):
    fit = resolve_fit(
        p["building_fit"],
        p.get("development_selected_variant_id"),
        p.get("pick_place_model_revision"),
        p.get("floor_count"),
    )
    if (
        p.get("pick_place_asset") != fit.rule["asset"]
        or p.get("building_geometry_basis") != "placement_plot"
        or p.get("native_home_plot")
        or p.get("_plan_scenario")
        or p.get("user_generated_source_id")
        or p.get("building_footprint_scale", 1) != 1
        or p.get("development_height_override_m") is not None
        or p.get("floors") != fit.floors
        or any(
            type(p.get(k)) not in (int, float)
            or not math.isclose(p[k], fit.height, abs_tol=0.001)
            for k in ("height", "height_m")
        )
    ):
        raise ValueError("The saved model does not match its dimensions and storeys.")
    return fit


def validate_fit(zone_type, p, coordinates):
    if not p or p.get("building_fit") is None:
        return
    fit = saved_fit(p)
    ring = list(coordinates)
    if len(ring) == 5 and ring[0] == ring[-1]:
        ring.pop()
    if zone_type not in ("building", "residential") or len(ring) != 4:
        raise ValueError("An adjusted building needs a rectangular placement plot.")
    east = 111320 * math.cos(math.radians(sum(v[1] for v in ring) / 4))
    w, d = fit.dimensions("model")
    # Allow a larger saved parcel, but never an undersized or sheared plot.
    for i, minimum in enumerate((w, d, w, d)):
        a, b, c = ring[i], ring[(i + 1) % 4], ring[(i + 2) % 4]
        dx, dy = (b[0] - a[0]) * east, (b[1] - a[1]) * 111320
        nx, ny = (c[0] - b[0]) * east, (c[1] - b[1]) * 111320
        length = math.hypot(dx, dy)
        if length < minimum - 0.02 or abs(dx * nx + dy * ny) > 0.02 * length:
            raise ValueError("The changed model needs a larger rectangular plot.")
