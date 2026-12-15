"""Anonymous diagram of the immediate CityPrompt site for the park design pass."""

import base64
from io import BytesIO
from typing import Annotated

from PIL import Image, ImageDraw
from pydantic import BaseModel, ConfigDict, Field

Metres = Annotated[float, Field(ge=-250, le=250, allow_inf_nan=False)]
Point = tuple[Metres, Metres]
Footprint = Annotated[list[Point], Field(min_length=3, max_length=32)]


class ParkContext(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    paths: list[tuple[Point, Point]] = Field(max_length=24)
    blocks: list[Footprint] = Field(max_length=12)
    gates: list[Point] = Field(max_length=4)

    def diagram(self, outline):
        image = Image.new("RGB", (512, 512), "#f6f5ee")
        draw = ImageDraw.Draw(image)
        scale = 480 / (2 * max(abs(v) for p in outline for v in p) + 28)

        def pixel(p):
            return tuple(round(256 + scale * v) for v in p)

        for ring in self.blocks:
            draw.polygon(list(map(pixel, ring)), fill="#919799")
        draw.polygon(list(map(pixel, outline)), fill="#c8e8ac", outline="#196848", width=3)
        for a, b in self.paths:
            draw.line([pixel(a), pixel(b)], fill="#155bbe", width=max(3, round(scale * 2)))
        for gate in self.gates:
            x, y = pixel(gate)
            draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill="#d05216")
        buffer = BytesIO()
        image.save(buffer, "PNG")
        return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")

    def add_to(self, payload, outline):
        payload["instructions"] += (
            " The last user image before any public research references is an anonymous site diagram, "
            "not a style reference. Green is the park, blue shows walking routes, orange dots mark "
            "potential entrances, grey areas are neighbouring obstacles. Adapt circulation, planting, "
            "seating and water to this site. Use the garden references for design inspiration only. "
            "The editor checks and builds actual links to adjacent paths."
        )
        payload["input"][0]["content"].extend(
            [
                {"type": "input_text", "text": "Site diagram in local metres, aligned to the supplied perimeter."},
                {"type": "input_image", "detail": "low", "image_url": self.diagram(outline)},
            ]
        )
