"""The application owns dimensions, evidence and budgets. Blender receives only validated data."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Surface = Literal[
    "red brick",
    "brown brick",
    "historic brick",
    "sandstone",
    "brownstone",
    "limestone",
    "concrete",
    "stucco",
    "wood siding",
    "timber",
    "painted metal",
    "weathered metal",
    "glass",
    "membrane",
    "shingles",
    "clay tiles",
]
Quality = Literal["quick", "standard", "premium"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)


class Dimensions(Strict):
    width: float = Field(ge=4.5, le=60)
    depth: float = Field(ge=6, le=48)
    height: float = Field(ge=3, le=180)
    storeys: int = Field(ge=1, le=50)
    entry: float = Field(ge=0, le=2.8)
    floor: float = Field(ge=2.45, le=5)
    chimney_top: float = Field(ge=0, le=184)


class Evidence(Strict):
    feature: str = Field(min_length=1, max_length=120)
    basis: Literal["observed", "written", "inferred", "user"]
    source: str = Field(max_length=160)
    confidence: Literal["high", "medium", "low"]


class Design(Strict):
    version: Literal[1]
    name: str = Field(min_length=1, max_length=80)
    style: str = Field(min_length=1, max_length=90)
    construction: str = Field(min_length=1, max_length=120)
    family: Literal["house", "rowhouse", "apartment", "shop", "tower", "landmark"]
    dimensions: Dimensions
    bays: int = Field(ge=2, le=18)
    doors: int = Field(ge=1, le=4)
    entrance: Literal["left", "centre", "right"]
    glazing: Literal["sash", "casement", "curtain"]
    window_width: float = Field(ge=0.55, le=4)
    window_fraction: float = Field(ge=0.38, le=0.82)
    door_width: float = Field(ge=0.92, le=2.6)
    party_walls: bool
    ground_use: Literal["residential", "commercial", "lobby"]
    balcony: Literal["none", "projecting", "recessed"]
    bay_projection: float = Field(ge=0, le=1.4)
    setback: float = Field(ge=0, le=3)
    ornament: Literal["plain", "trim", "italianate"]
    wall: Surface
    trim: Surface
    side: Surface
    roof_finish: Surface
    roof: Literal["flat", "gable", "hip"]
    skylight: bool
    evidence: list[Evidence] = Field(min_length=1, max_length=28)

    @model_validator(mode="after")
    def coherent(self):
        d = self.dimensions
        if self.doors > self.bays or self.bays * d.storeys > 340:
            raise ValueError("Reduce the bay count or building height.")
        pitch = d.width / self.bays
        if max(self.window_width, self.door_width) + 0.32 > pitch:
            raise ValueError("Openings need at least 32 cm of combined pier space.")
        if d.entry and (d.entry < 1.85 or d.storeys < 2):
            raise ValueError("A raised parlour needs a garden level of at least 1.85 m.")
        if d.chimney_top and not d.height + 0.6 <= d.chimney_top <= d.height + 4:
            raise ValueError("Check chimney height above the roof.")
        if self.setback and d.storeys < 3:
            raise ValueError("An upper setback needs at least three storeys.")
        if self.bay_projection and self.balcony != "none":
            raise ValueError("Choose either projecting bays or balconies for this frontage.")
        if self.roof != "flat" and (self.setback or self.skylight):
            raise ValueError("This roof requires a continuous upper floor and no skylight.")
        if self.ornament == "italianate" and min(self.levels()[-1], d.height) < 2.7:
            raise ValueError("The bracketed cornice requires more headroom.")
        if d.entry and self.door_width + 0.44 > pitch:
            raise ValueError("The stoop is too wide for this bay.")
        if not 2.4 <= self.levels()[int(bool(d.entry))] <= 5.8:
            raise ValueError("The remaining ground floor is outside 2.4–5.8 m. Check height and floors.")
        return self

    def levels(self):
        d = self.dimensions
        typical = [d.floor] * (d.storeys - 1 - int(bool(d.entry)))
        if len(typical) > 1 and self.ornament == "italianate":
            typical[0] += 0.14
            typical[-1] -= 0.14
        return ([d.entry] if d.entry else []) + [round(d.height - sum(typical) - d.entry, 5)] + typical

    def compile(self, quality: Quality):
        d = self.dimensions
        main = int(bool(d.entry))
        head = min(self.levels()[main] - 0.37, 3.22 if self.ornament == "italianate" else 2.68)
        if self.ornament == "italianate" and main == d.storeys - 1:
            head = min(head, self.levels()[main] - 1.01)
        openings = []
        for i, h in enumerate(self.levels()):
            sill = (
                0.16
                if self.glazing == "curtain" or (self.ground_use == "commercial" and i == main)
                else 0.48 if i < main else min(0.78, h * 0.21)
            )
            top_clearance = 1.01 if self.ornament == "italianate" and i == d.storeys - 1 else 0.37
            tall = h - sill - 0.21 if sill == 0.16 else min(h - sill - top_clearance, h * self.window_fraction)
            openings.append(round(tall, 4))
        return {
            **self.model_dump(),
            "levels": self.levels(),
            "quality": quality,
            "footprint_m": [[0, 0], [d.width, 0], [d.width, d.depth], [0, d.depth]],
            "bay_pitch_m": d.width / self.bays,
            "window_heights_m": openings,
            "principal_opening_m": [self.door_width, head],
            "grid_x_m": [round(i * d.width / self.bays, 5) for i in range(self.bays + 1)],
            "source_version": "cityprompt-blender-1",
        }


class Overrides(Strict):
    width: float | None = Field(None, ge=4.5, le=60)
    depth: float | None = Field(None, ge=6, le=48)
    height: float | None = Field(None, ge=3, le=180)
    floor: float | None = Field(None, ge=2.45, le=5)
    storeys: int | None = Field(None, ge=1, le=50)
    entry: float | None = Field(None, ge=0, le=2.8)
    style: str | None = Field(None, min_length=1, max_length=90)
    wall: Surface | None = None
    roof: Literal["flat", "gable", "hip"] | None = None
    ground_use: Literal["residential", "commercial", "lobby"] | None = None


def constrain(spec: Design, overrides: Overrides) -> Design:
    raw = spec.model_dump()
    d = raw["dimensions"]
    locks = overrides.model_dump(exclude_none=True)
    for key, value in locks.items():
        if key in d:
            d[key] = value
        else:
            raw[key] = value
    old = spec.dimensions
    if "width" in locks:
        raw["bays"] = min(18, max(2, round(spec.bays * d["width"] / old.width)))
    if "height" not in locks:
        principal = spec.levels()[int(bool(old.entry))]
        typical = d["storeys"] - 1 - int(bool(d["entry"]))
        d["height"] = round(principal + d["entry"] + d["floor"] * typical, 5)
    elif (
        "floor" not in locks
        and (d["height"], d["storeys"], d["entry"]) != (old.height, old.storeys, old.entry)
        and d["storeys"] > int(bool(d["entry"])) + 1
    ):
        d["floor"] = (d["height"] - d["entry"]) / (d["storeys"] - int(bool(d["entry"])))
    if d["chimney_top"]:
        d["chimney_top"] += d["height"] - old.height
    if locks:
        raw["evidence"] = [
            {
                "feature": key,
                "basis": "user",
                "confidence": "high",
                "source": "Explicit control, value " + str(value),
            }
            for key, value in locks.items()
            if value != getattr(old, key, getattr(spec, key, None))
        ] + raw["evidence"]
        raw["evidence"] = raw["evidence"][:28]
    return Design.model_validate(raw)
