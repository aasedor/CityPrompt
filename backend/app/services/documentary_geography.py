"""Optional Calgary map evidence for the four horizontal Documentary cameras."""

import asyncio
import json
import logging
import math

import httpx
from pyproj import CRS, Transformer
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import transform
from shapely.errors import GEOSException

from app.schemas.documentary360 import DIRECTIONS, FOV

log = logging.getLogger(__name__)
RANGE = 500
BUILDINGS, WATER, CITY = "uc4c-6kbd", "47bt-eefd", "erra-cqp9"
LICENCE = "Contains information licensed under the Open Government Licence – City of Calgary."
LIMIT = 5000
ORIGIN = Point(0, 0)


async def _fetch(client, dataset, bounds, column=None):
    params = {
        "$select": "multipolygon" + ("," + column if column else ""),
        "$where": f"intersects(multipolygon, '{bounds}')",
        "$limit": LIMIT,
    }
    async with client.stream("GET", f"https://data.calgary.ca/resource/{dataset}.json", params=params) as resp:
        resp.raise_for_status()
        body = bytearray()
        async for part in resp.aiter_bytes():
            if len(body) + len(part) > 12 * 1024 * 1024:
                raise ValueError("Oversized map data")
            body.extend(part)
    rows = json.loads(body)
    if not isinstance(rows, list) or len(rows) >= LIMIT:
        raise ValueError("Incomplete map data")
    return rows


def _point(angle):
    rad = math.radians(angle)
    return RANGE * math.sin(rad), RANGE * math.cos(rad)


def _read_area(rows, project):
    for row in rows:
        geom = transform(project, shape(row["multipolygon"]))
        if geom.geom_type not in ("Polygon", "MultiPolygon") or geom.is_empty or not geom.is_valid:
            raise ValueError("Invalid map geometry")
        if geom.distance(ORIGIN) <= RANGE:
            yield geom, row.get("bldg_code_desc")


def analyse(lon, lat, city, water, roofs):
    local = CRS.from_proj4(f"+proj=aeqd +lat_0={lat} +lon_0={lon} +datum=WGS84 +units=m")
    project = Transformer.from_crs(4326, local, always_xy=True).transform
    if not any(g.contains(ORIGIN) and g.boundary.distance(ORIGIN) > RANGE for g, _ in _read_area(city, project)):
        return {}
    wet = [g for g, _ in _read_area(water, project)]
    buildings = list(_read_area(roofs, project))
    if not buildings:
        return {}
    result = {}
    for i, direction in enumerate(DIRECTIONS[:4]):
        yaw = 90 * i  # The gallery opening bearing is independent of the captured cube axes.
        sector = Polygon([(0, 0)] + [_point(yaw - FOV / 2 + k / 2) for k in range(2 * FOV + 1)])
        ray = LineString([(0, 0), _point(yaw)])
        # Avoid false negatives on the chord between two samples at the outer arc.
        mapped = any(g.distance(sector) <= 0.01 for g in wet)
        hits = []
        for geom, code in buildings:
            if not geom.intersects(ray):
                continue
            for part in getattr(geom, "geoms", [geom]):
                if part.area < 40 or not part.intersects(ray) or part.contains(ORIGIN):
                    continue
                kind = {"Commercial": "commercial", "Residential Roof Outline": "residential"}.get(code, "")
                hits.append((round(ray.intersection(part).distance(ORIGIN)), kind, round(part.area)))
        facts = {"bearing": yaw, "mapped_water": mapped}
        if hits:
            distance, kind, area = min(hits)
            facts.update(distance_m=distance, use=kind, area_m2=area)
        result[direction] = facts
    return result


def brief(facts):
    if not facts:
        return ""
    text = f"Calgary, Alberta. Existing map context for this {FOV}° view within {RANGE} m. "
    if "distance_m" in facts:
        kind = " ".join(s for s in ("large" if facts["area_m2"] >= 3000 else "", facts["use"], "building") if s)
        text += (
            f"The centreline crosses a mapped {kind} footprint about {facts['distance_m']} m away. "
            "Keep visible facade fragments, rooflines and paving in gaps. "
            "Respect occlusion and the supplied design. Never draw a hidden or replaced structure. "
        )
    if facts["mapped_water"]:
        return text + "Mapped water may be hidden. Keep only water already visible in the source."
    return text + (
        "No water is mapped in this sector. Keep dry surfaces continuous. Do not invent a waterfront, "
        "ocean, distant shore or reflections. Preserve actual visible water and explicit design features."
    )


async def load_geography(lon, lat):
    # Coarse extent only. Never send imagery, exact pin or project information to the data service.
    if not (-114.4 < lon < -113.8 and 50.8 < lat < 51.3):
        return {}
    x, y = round(lon, 3), round(lat, 3)
    corners = [(x + i * 0.008, y + j * 0.0055) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]]
    bounds = "POLYGON((" + ",".join(f"{a:.4f} {b:.4f}" for a, b in corners) + "))"
    try:
        async with asyncio.timeout(12), httpx.AsyncClient(timeout=8) as client:
            rows = await asyncio.gather(
                _fetch(client, CITY, bounds),
                _fetch(client, WATER, bounds),
                _fetch(client, BUILDINGS, bounds, "bldg_code_desc"),
            )
            return await asyncio.to_thread(analyse, lon, lat, *rows)
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError, AttributeError, GEOSException):
        log.warning("Documentary 360 geographic context unavailable")
        return {}
