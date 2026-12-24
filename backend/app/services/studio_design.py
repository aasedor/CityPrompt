"""Validate bounded student designs without publishing catalogue assets."""

import math
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    ValidationError,
    model_validator,
)


class Plot(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=64)
    colour: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class BuildingBase(Plot):
    kind: Literal["building"]
    width: int = Field(ge=12, le=60)
    depth: int = Field(ge=12, le=50)
    use: Literal["mixed use", "office", "residential"]
    storeys: int = Field(ge=1, le=20)
    roof: Literal["terrace", "gable", "flat"]
    balconies: bool
    entry: Literal["left", "centre", "right"]


class StudioBuilding(BuildingBase):
    version: Literal[1]


class DetailedBuilding(BuildingBase):
    version: Literal[2]
    cladding: Literal["brick", "timber", "smooth"]
    balconyStyle: Literal["projecting", "recessed"]
    eaves: Literal["simple", "timber"]


class GardenCourt(DetailedBuilding):
    form: Literal["garden court"]
    width: int = Field(ge=26, le=60)
    depth: int = Field(ge=18, le=50)
    storeys: int = Field(ge=3, le=20)
    roof: Literal["terrace"]
    balconyStyle: Literal["projecting"]


class Volume(BaseModel):
    """A loft of convex horizontal sections. All plan coordinates are percentages."""

    model_config = ConfigDict(extra="forbid", strict=True)
    plan: Literal["box", "oval", "rounded"]
    x: int = Field(ge=0, le=100)
    z: int = Field(ge=0, le=100)
    width: int = Field(ge=15, le=100)
    depth: int = Field(ge=15, le=100)
    height: int = Field(ge=20, le=100)
    midX: int = Field(ge=-45, le=45)
    midZ: int = Field(ge=-45, le=45)
    midScale: int = Field(ge=35, le=145)
    topX: int = Field(ge=-45, le=45)
    topZ: int = Field(ge=-45, le=45)
    topScale: int = Field(ge=35, le=145)
    twist: int = Field(ge=-55, le=55)
    base: Literal["solid", "colonnade", "splayed"]
    skin: Literal[
        "curtain wall",
        "projecting windows",
        "ribbon",
        "punched",
        "wrap balconies",
        "arched balconies",
    ]
    rhythm: Literal["regular", "wave", "staggered"]
    colour: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    crown: Literal["flat", "lattice", "lantern", "vault"]


class SculptureSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    use: Literal["mixed use", "office", "residential"]
    entry: Literal["left", "centre", "right"]
    volumes: list[Volume] = Field(min_length=1, max_length=4)


class EntrancePortal(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    wing: int = Field(ge=0, le=3)
    bearing: int = Field(ge=0, le=359)
    style: Literal["pointed arch", "round arch"]
    colour: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class SculptedBuilding(DetailedBuilding, SculptureSpec):
    portal: EntrancePortal | None = None
    form: Literal["sculpted"]
    roof: Literal["flat"]
    balconies: Literal[False]
    cladding: Literal["smooth"]
    balconyStyle: Literal["projecting"]
    eaves: Literal["simple"]

    @model_validator(mode="after")
    def check_colour(self):
        if self.portal and self.portal.wing >= len(self.volumes):
            raise ValueError("Choose an entrance on an existing part.")
        if self.colour != self.volumes[0].colour:
            raise ValueError("The main colour must match the first part.")
        return self


# Calgary Tower, operator facts and 1968 construction report (see studio_landmarks).
CALGARY_TOWER_METRES = dict(height=190.8, deck=155.0, base=20.12, neck=9.45, pod=27.13)


class TowerProfile(BaseModel):
    """Metres, measured from grade. Occupied floors belong to the pod, not the shaft."""

    model_config = ConfigDict(extra="forbid", strict=True)
    height: float = Field(ge=40, le=500)
    deck: float = Field(ge=20, le=490)
    base: float = Field(ge=2, le=48)
    neck: float = Field(ge=2, le=40)
    pod: float = Field(ge=10, le=50)
    band: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    glass: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class ObservationTower(DetailedBuilding):
    form: Literal["observation tower"]
    tower: TowerProfile
    reference: Literal["calgary-tower", "concept"]
    cladding: Literal["smooth"]
    balconyStyle: Literal["projecting"]
    eaves: Literal["simple"]
    entry: Literal["centre"]
    roof: Literal["flat"]
    balconies: Literal[False]
    use: Literal["mixed use"]
    storeys: int = Field(ge=1, le=6)

    @model_validator(mode="after")
    def check_profile(self):
        t = self.tower
        if self.reference == "calgary-tower" and (
            any(getattr(t, key) != value for key, value in CALGARY_TOWER_METRES.items())
            or (self.width, self.depth, self.storeys) != (28, 28, 4)
        ):
            raise ValueError("The landmark dimensions have changed.")
        if (
            t.neck > t.base
            or t.base > t.pod
            or t.neck > 0.72 * t.pod
            or t.pod > min(self.width, self.depth)
            or t.deck < 0.45 * t.height
            or t.deck + 3.2 * self.storeys + 2 > t.height
        ):
            raise ValueError("The tower needs a clear shaft, an occupied pod and space for its crown.")
        return self


BUILDINGS = TypeAdapter(StudioBuilding | DetailedBuilding | GardenCourt | SculptedBuilding | ObservationTower)


def sculpted_sections(d: SculptedBuilding):
    """Same control rings as volumePlan.ts. The tallest part sets the storey count."""
    tallest = max(v.height for v in d.volumes)
    for v in d.volumes:
        count = max(1, math.floor(d.storeys * v.height / tallest + 0.5))
        w, b = d.width * v.width / 100, d.depth * v.depth / 100
        pitch = 1.55 if v.skin in ("curtain wall", "wrap balconies", "arched balconies") else 3.1
        nx, nz = (max(2, math.floor(a / pitch + 0.5)) for a in (w, b))
        if v.plan == "box":
            edges = [(1, -1, nz), (1, 1, nx), (-1, 1, nz), (-1, -1, nx)]
            points = [
                (x + (u - x) * j / n, z + (s - z) * j / n)
                for (x, z, n), (u, s, _) in zip(edges, edges[1:] + edges[:1])
                for j in range(n)
            ]
        else:
            power = 1 if v.plan == "oval" else 0.48

            def curve(a):
                return 0 if abs(a) < 1e-10 else math.copysign(abs(a) ** power, a)

            segments = 4 * max(
                8 if v.skin.endswith("balconies") else 3,
                math.floor((nx + nz) * 0.43 + 0.5),
            )
            points = [
                (
                    curve(math.cos(i * math.tau / segments)),
                    curve(math.sin(i * math.tau / segments)),
                )
                for i in range(segments)
            ]
        levels = []
        for i in range(count + 1):
            t = i / count

            # Quadratic easing to the middle control ring, then out to the roof.
            def blend(start, mid, end):
                return mid + ((start if t < 0.5 else end) - mid) * (2 * t - 1) ** 2

            scale = blend(100, v.midScale, v.topScale) / 200
            cx = d.width * v.x / 100 + w * blend(0, v.midX, v.topX) / 100
            cz = d.depth * v.z / 100 + b * blend(0, v.midZ, v.topZ) / 100
            phi = math.radians(t * v.twist)
            c, s = math.cos(phi) * scale, math.sin(phi) * scale
            levels.append([(cx + w * x * c - b * z * s, cz + w * x * s + b * z * c) for x, z in points])
        yield v, count, levels


def sculpted_floor_area(d: SculptedBuilding) -> float:
    """Measure the union of floor plates, counting inset lobbies but excluding open arcades."""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union

    parts = list(sculpted_sections(d))
    xs, zs = zip(*(p for _, _, levels in parts for ring in levels for p in ring))
    sx = (d.width - 3) / (max(xs) - min(xs))
    sz = (d.depth - 3) / (max(zs) - min(zs))
    area = 0.0
    for level in range(d.storeys):
        plates = []
        for v, count, levels in parts:
            if level >= count:
                continue
            ring = levels[level]
            if level == 0 and count > 1 and v.base != "solid":
                ring = levels[1]
                x, z = ring[0]
                u, b = ring[len(ring) // 2]
                ring = [((x + u) * 0.18 + a * 0.64, (z + b) * 0.18 + c * 0.64) for a, c in ring]
            plates.append(Polygon(ring))
        area += unary_union(plates).area * sx * sz
    return round(area, 2)


def court_floor_area(d: GardenCourt) -> float:
    """Sum the enclosed rear spine and arms, matching courtPlan's eight chords per quarter circle."""
    half = (d.width - 4.2) / 2
    rear = (d.depth - 4.2) / 2
    wing, spine = 0.64 * half, 0.84 * rear
    back = min(3.6, 0.38 * wing, 0.4 * spine)
    trim = 1 - 4 * math.sin(math.pi / 16)
    total = 0.0
    for i in range(d.storeys):
        remaining = (d.storeys - 1 - i) / (d.storeys - 1)
        end = half * (0.84 if i == d.storeys - 1 else 1)
        total += 2 * end * spine - 2 * trim * back**2
        for ratio in (min(1, 1.32 * remaining), min(0.88, 1.26 * (remaining - 0.19))):
            length = 1.16 * rear * ratio
            if length < 4.5:
                total -= trim * back**2
            else:
                tip = min(5.2, wing * 0.44, length - 2.2)
                # Two rounded outside corners and one inside return per wing.
                total += wing * length - trim * (2 * tip**2 - 2.05**2)
    return round(total, 2)


BedRadius = Annotated[int, Field(ge=25, le=100)]


class Landscape(BaseModel):
    """Eight shared handles or independent groups for each of four planting panels."""

    model_config = ConfigDict(extra="forbid", strict=True)
    outline: (
        Annotated[list[BedRadius], Field(min_length=8, max_length=8)]
        | Annotated[list[BedRadius], Field(min_length=32, max_length=32)]
    )
    hedge: Literal["none", "border", "scroll", "topiary"]
    hedgeHeight: int = Field(ge=25, le=150)
    treeForm: Literal["natural", "boxed", "conical"]
    palette: Literal["meadow", "formal", "woodland"]


class ParkOptions(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    centre: Literal[
        "fountain",
        "lawn",
        "pavilion",
        "playground",
        "pool",
        "pond",
        "rill",
        "goat statue",
        "stag statue",
        "abstract sculpture",
        "obelisk",
    ]
    path: Literal["cross", "loop", "curved"]
    pathWidth: int = Field(ge=2, le=4)
    beds: bool
    trees: int = Field(ge=0, le=24)
    benches: int = Field(ge=0, le=8)


class LandscapeSpec(ParkOptions):
    colour: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    landscape: Landscape


class ParkPlot(Plot):
    version: Literal[1]
    kind: Literal["park"]
    width: int = Field(ge=24, le=90)
    depth: int = Field(ge=24, le=90)


class StudioPark(ParkOptions, ParkPlot):
    # Legacy parks retain their original shape, schema and geometry.
    centre: Literal["fountain", "lawn", "pavilion", "playground"]
    path: Literal["cross", "loop"]


class LandscapedPark(LandscapeSpec, ParkPlot):
    pass


class HybridPark7(LandscapedPark):
    """Opt-in local layout. Keep provider and rectangular park contracts unchanged."""

    hybrid7: Literal["memorial", "parterre", "promenade", "pond", "commons", "custom"]


PARKS = TypeAdapter(StudioPark | LandscapedPark | HybridPark7)


def check_park_outline(points):
    """Shared metric checks for a saved footprint and a local creator brief."""
    from shapely.geometry import Polygon

    if not 3 <= len(points) <= 32 or not all(math.isfinite(v) for p in points for v in p):
        raise ValueError("Draw a park with 3 to 32 corners.")
    polygon = Polygon(points)
    if (
        not polygon.is_valid
        or polygon.area < 200
        or any(math.dist(a, b) < 0.249 for a, b in zip(points, points[1:] + points[:1]))
    ):
        raise ValueError("Draw a simple park outline of at least 200 square metres.")
    # Use the same longest edge and tie tolerance as the local preview.
    length = angle = 0.0
    for (x, y), (u, v) in zip(points, points[1:] + points[:1]):
        if math.hypot(u - x, v - y) > length + 0.01:
            length, angle = math.hypot(u - x, v - y), math.atan2(v - y, u - x)
    c, s = math.cos(angle), math.sin(angle)
    xs = [x * c + y * s for x, y in points]
    ys = [y * c - x * s for x, y in points]
    if math.hypot(max(xs) - min(xs), max(ys) - min(ys)) > 220.01 or polygon.buffer(-5.24).is_empty:
        raise ValueError("Use a site with a clear central garden at least 10.5 m wide and a diagonal up to 220 m.")


def validate_studio_zone(zone_type, properties, coordinates):
    props = properties or {}
    design = props.get("studio_design")
    if "studio_park_outline" in props and (
        props["studio_park_outline"] is not True or zone_type != "green_space" or design is None
    ):
        raise ValueError("Use a fitted outline with a park design only.")
    if design is None:
        return
    try:
        if zone_type == "building" and props.get("user_generated_source_id"):
            BUILDINGS.validate_python(design)
            return
        if (
            zone_type != "green_space"
            or props.get("green_space_native_layout")
            or props.get("green_space_archetype_id")
        ):
            raise ValueError("Choose one design for this site.")
        park = PARKS.validate_python(design)
    except ValidationError as exc:
        raise ValueError("Check the dimensions and options in the design creator.") from exc
    if props.get("studio_park_outline"):
        ring = list(coordinates)
        if len(ring) > 3 and ring[0][:2] == ring[-1][:2]:
            ring.pop()
        if not 3 <= len(ring) <= 32 or any(len(p) < 2 or not (-180 <= p[0] <= 180 and -90 <= p[1] <= 90) for p in ring):
            raise ValueError("Invalid park coordinates.")
        east = 111320 * math.cos(math.radians(sum(p[1] for p in ring) / len(ring)))
        check_park_outline([((p[0] - ring[0][0]) * east, (p[1] - ring[0][1]) * 111320) for p in ring])
        return
    if isinstance(park, HybridPark7):
        raise ValueError("Draw a park boundary before using Hybrid RLASM 7.0.")
    # Existing rectangular parks keep their original dimensional contract.
    ring = list(coordinates)
    if len(ring) == 5 and ring[0][:2] == ring[-1][:2]:
        ring.pop()
    if len(ring) != 4:
        raise ValueError("Use a rectangular footprint for this park.")
    east = 111320 * math.cos(math.radians(sum(p[1] for p in ring) / 4))
    edges = [((b[0] - a[0]) * east, (b[1] - a[1]) * 111320) for a, b in zip(ring, ring[1:] + ring[:1])]
    for i, ((dx, dy), length) in enumerate(zip(edges, [park.width, park.depth] * 2)):
        x, y = edges[(i + 1) % 4]
        if abs(math.hypot(dx, dy) - length) > 0.30 or abs(dx * x + dy * y) > 0.01 * park.width * park.depth:
            raise ValueError("Move or rotate this park. To change its dimensions, edit a copy in Create park.")


def checked_building(raw, measured):
    try:
        d = BUILDINGS.validate_json(raw)
    except ValidationError as exc:
        raise ValueError("Check the building design settings.") from exc
    expected = 4.2 + 3.2 * (d.storeys - 1) + {"gable": 3, "flat": 0.6, "terrace": 2.6}[d.roof]
    if isinstance(d, SculptedBuilding):
        expected += 2 * int(any(n == d.storeys and part.crown != "flat" for part, n, _ in sculpted_sections(d)))
    if isinstance(d, ObservationTower):
        expected = d.tower.height
    footprint = sorted((d.width, d.depth))
    if any(
        abs(measured[k] - x) > 0.05 for k, x in zip(("width_m", "depth_m", "height_meters"), [*footprint, expected])
    ):
        raise ValueError("The saved model dimensions do not match its design. Please rebuild it.")
    # Keep frontage and depth in authoring order instead of short-axis order.
    return {
        **measured,
        "width_m": d.width,
        "depth_m": d.depth,
        "studio_design": d.model_dump(),
    }


def studio_floor_area(properties: dict, model: dict) -> float | None:
    """Concept estimate from enclosed walls. Never multiply the placement pad by storeys."""
    specs = model.get("specifications") or {}
    imported = specs.get("imported_glb") or {}
    marker = specs.get("user_generated_model") or {}
    source = properties.get("user_generated_source_id")
    if not source or source != marker.get("source_building_id") or not imported.get("source_sha256"):
        return None
    try:
        d = BUILDINGS.validate_python(imported.get("studio_design"))
    except ValidationError:
        return None
    if (
        properties.get("studio_design") != d.model_dump()
        or properties.get("building_footprint_scale", 1) != 1
        or properties.get("development_height_override_m") is not None
        or model.get("floors") != d.storeys
        or imported.get("width_m") != d.width
        or imported.get("depth_m") != d.depth
    ):
        return None
    if isinstance(d, ObservationTower):
        # Circular pod only. The shaft, spire and rectangular placement pad are not occupied floors.
        return round(math.pi * (d.tower.pod / 2) ** 2 * d.storeys, 2)
    if isinstance(d, GardenCourt):
        return court_floor_area(d)
    if isinstance(d, SculptedBuilding):
        return sculpted_floor_area(d)
    balconies = d.balconies and d.storeys > 1
    recessed = balconies and isinstance(d, DetailedBuilding) and d.balconyStyle == "recessed"
    front = 1.55 if balconies and not recessed else 0.95
    width = d.width - 0.48
    area = width * (d.depth - front - 0.24) * d.storeys
    if recessed:
        # Mirrors buildingEnvelope. Every third bay starting at index 1 is open
        # between 480 mm piers for the first 1.5 m of each upper storey.
        bays = max(3, math.floor(width / 3.6 + 0.5))
        area -= ((bays + 1) // 3) * (width / bays - 0.48) * 1.5 * (d.storeys - 1)
    return round(area, 2)


def check_studio_revision(previous: dict, current: dict):
    """A building is a frozen import. A park can change contents within its original plot."""
    old = previous.get("studio_design")
    new = current.get("studio_design")
    if previous.get("studio_park_outline") != current.get("studio_park_outline"):
        raise ValueError("Place a new park to change its footprint type.")
    if old is None and new is None:
        return
    if not isinstance(old, dict) or not isinstance(new, dict) or old.get("kind") != new.get("kind"):
        raise ValueError("Place a new design to change this model.")
    if old.get("kind") == "building":
        if old != new or previous.get("user_generated_source_id") != current.get("user_generated_source_id"):
            raise ValueError("Edit a copy to change a placed building.")
    elif any(old.get(key) != new.get(key) for key in ("width", "depth")):
        raise ValueError("Create a copy to resize this park.")
