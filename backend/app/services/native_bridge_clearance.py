"""Measured modular bridge reservations, separate from at-grade street joins."""

import math
from typing import NamedTuple

from shapely.geometry import Polygon

from app.services.native_modular_bridge import is_modular_bridge, modular_bridge_profile
from app.services.native_specialist_streets import validate_specialist_properties
from app.services.surface_path import surface_path_width


# Source 0dbeb273… retains complete end piers 5/3 m beyond each nominal
# end module. The five public bridge programme dimensions remain unchanged.
_SUPPORT_OVERLAP_M = {"timber_covered_bridge_route_v1": 5 / 3}
_AREA_TOLERANCE_M2 = 1e-6
_TIED_ARCH = "tied_arch_shared_bridge_route_v1"
_CYCLE_FLYOVER = "swooping_cycle_flyover_route_v1"
_GROUND_FINISH_M = 0.08  # publicRealmDepthPolicy.ts, shared with the flat paths
_CONNECTION_LANDING_M = 1.5  # bridgeGroundApproaches.ts


class GroundApproach(NamedTuple):
    direction: int
    station: float
    lateral: float
    width: float


def _has_ground_approaches(properties, profile):
    return properties.get("bridge_ground_approaches") is True and profile["id"] in (_TIED_ARCH, _CYCLE_FLYOVER)


def _ground_approaches(profile, length):
    """Read the two terminal sections from the approved walking geometry."""
    bridge = profile["program"]["bridge"]
    if profile["id"] == _CYCLE_FLYOVER:
        # The source already has ramps. Pave to the first exposed cross
        # section above the prepared finish without extending the locked GLB.
        points = bridge["walkingPaths"][0]["points"]
        approaches = []
        for direction, station, path in ((-1, 0, points), (1, length, points[::-1])):
            before, after = next((a, b) for a, b in zip(path, path[1:]) if a[2] < _GROUND_FINISH_M <= b[2])
            fraction = (_GROUND_FINISH_M - before[2]) / (after[2] - before[2])
            lateral = before[0] + fraction * (after[0] - before[0])
            approaches.append(GroundApproach(
                direction, station + direction * _CONNECTION_LANDING_M, lateral, bridge["clearWidthM"]
            ))
        return approaches
    approaches = []
    for direction, station, part in ((-1, 0, "bridge_left_end"), (1, length, "bridge_right_end")):
        tread = min(
            (path for path in bridge["walkingPaths"] if path["partKind"] == part and "surfacePolygon" in path),
            key=lambda path: path["points"][0][2],
        )
        polygon = tread["surfacePolygon"]
        part_length = next(piece["lengthM"] for piece in bridge["parts"] if piece["kind"] == part)
        outer_tread = max(direction * point[1] for point in polygon) - part_length / 2
        across = [point[0] for point in polygon]
        # A short run to the first stair tread, under the 9 m run limit.
        # City of Calgary Bridge Design Guidelines (2024), §4.3, printed p. 13.
        run = 12 * abs(tread["points"][0][2] - _GROUND_FINISH_M)
        extension = max(0, outer_tread + run) + _CONNECTION_LANDING_M
        approaches.append(GroundApproach(
            direction, station + direction * extension, (min(across) + max(across)) / 2, max(across) - min(across)
        ))
    return approaches


def _metric_route(route, has_approaches):
    if not isinstance(route, list):
        raise ValueError("Modular bridge clearance requires its explicit saved two-endpoint coordinate array.")
    origin = route[0]
    latitude = (origin[1] + route[-1][1]) / 2 if has_approaches else origin[1]
    sx = 111320 * math.cos(math.radians(latitude))

    def local(point):
        return ((point[0] - origin[0]) * sx, (point[1] - origin[1]) * 111320)

    dx, dy = local(route[-1])
    length = math.hypot(dx, dy)
    return local, length, dx / length, dy / length


def _corridor(ux, uy, half_width, start, end):
    return Polygon([
        (ux * station - uy * across, uy * station + ux * across)
        for station, across in (
            (start, -half_width), (start, half_width), (end, half_width), (end, -half_width)
        )
    ])


def validate_modular_bridge_footprint(geometry, properties):
    """Match a source bridge to its authored axis, even when width > span.

    Generic road principal-axis recovery is not valid for these wide stair and
    approach reservations. Retain the same 10 cm corridor tolerance as clearance.
    """
    validate_specialist_properties(properties)
    if not isinstance(geometry, Polygon) or geometry.is_empty or not geometry.is_valid or geometry.interiors:
        raise ValueError("Keep a complete valid modular bridge footprint.")
    profile = modular_bridge_profile(properties["road_selected_variant_id"])
    has_approaches = _has_ground_approaches(properties, profile)
    local, length, ux, uy = _metric_route(properties["plan_centerline"], has_approaches)
    start, end = (approach.station for approach in _ground_approaches(profile, length)) if has_approaches else (0, length)
    occupied = _corridor(ux, uy, profile["widthM"] / 2, start, end)
    footprint = Polygon([local(point) for point in geometry.exterior.coords])
    if not occupied.buffer(0.1).covers(footprint) or not footprint.buffer(0.1).covers(occupied):
        raise ValueError("Keep the modular bridge footprint aligned with its current saved two-endpoint route.")


def _path_meets_landing(approaches, overlap, local, ux, uy, half_width, other_properties):
    width = surface_path_width(other_properties)
    route = other_properties.get("plan_centerline")
    if width is None or not isinstance(route, list) or len(route) < 2:
        return False

    def position(point):
        x, y = local(point)
        return x * ux + y * uy, x * uy - y * ux

    for direction, station, lateral, clear_width in approaches:
        if width > clear_width + .02:
            continue
        inner = station - direction * _CONNECTION_LANDING_M
        landing = _corridor(ux, uy, half_width, station, inner)
        if not landing.buffer(.02).covers(overlap):
            continue
        for point, adjacent in ((route[0], route[1]), (route[-1], route[-2])):
            try:
                along, across = position(point)
                next_along, next_across = position(adjacent)
            except (ValueError, TypeError, IndexError, KeyError):
                continue
            outward = direction * (next_along - along)
            if math.hypot(along - station, across - lateral) <= .02 and (
                outward > 0 and outward >= .97 * math.hypot(outward, next_across - across)
            ):
                return True
    return False


def _validate_bridge_pair(bridge_coordinates, bridge_properties, other_coordinates, other_properties):
    validate_modular_bridge_footprint(Polygon(bridge_coordinates), bridge_properties)
    profile = modular_bridge_profile(bridge_properties["road_selected_variant_id"])
    has_approaches = _has_ground_approaches(bridge_properties, profile)
    local, length, ux, uy = _metric_route(bridge_properties["plan_centerline"], has_approaches)
    half = profile["widthM"] / 2
    occupied = Polygon([local(point) for point in bridge_coordinates]) if has_approaches else _corridor(ux, uy, half, 0, length)
    other = Polygon([local(point) for point in other_coordinates])
    overlap = occupied.intersection(other)
    if overlap.area <= _AREA_TOLERANCE_M2:
        return  # Shared ground endpoints and touching footprint edges stay usable.
    if has_approaches:
        if _path_meets_landing(_ground_approaches(profile, length), overlap, local, ux, uy, half, other_properties):
            return
        raise ValueError("Keep other routes clear of this bridge. Connect a pathway at its ground-level landing.")
    if profile["program"]["adapter"] == "source-span-bridge-v1":
        raise ValueError("Keep other objects clear of this bridge structure. Routes may meet at its endpoints.")
    if (
        isinstance(other_properties.get("lane_count"), bool)
        or other_properties.get("lane_count") != 0
        or surface_path_width(other_properties) is None
    ):
        raise ValueError(
            "Keep other bridge structures and motor roads outside this modular bridge; ground endpoints may touch."
        )
    bridge = profile["program"]["bridge"]
    reserve = bridge["approachM"] + bridge["endM"] + _SUPPORT_OVERLAP_M[profile["id"]]
    clear_span = _corridor(ux, uy, half, reserve, length - reserve)
    if not clear_span.buffer(1e-6).covers(overlap):
        raise ValueError(
            "Keep paths outside the modular bridge stairs, end structures and support piers; use its clear central opening."
        )


def validate_modular_bridge_overlap(candidate_coordinates, candidate_properties, neighbours):
    """Check either edit direction using full width polygon footprints."""
    candidate_bridge = is_modular_bridge(candidate_properties)
    for coordinates, properties in neighbours:
        if candidate_bridge:
            _validate_bridge_pair(candidate_coordinates, candidate_properties, coordinates, properties)
        elif is_modular_bridge(properties):
            _validate_bridge_pair(coordinates, properties, candidate_coordinates, candidate_properties)
