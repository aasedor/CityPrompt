"""Wire contract for one confirmed, paired Documentary panorama."""

from base64 import b64decode
from io import BytesIO
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field

from app.core.image_models import SUNBURST_IMAGE_MODEL, OPENAI_IMAGE_CREDIT_MULTIPLIERS

STYLE = "documentary-360"
DIRECTIONS = ("north", "east", "south", "west", "up", "down")
COUNT = len(DIRECTIONS) * 2
# Same per-edit price as the standard photographic Sunburst image option.
CREDITS = COUNT * 13 * OPENAI_IMAGE_CREDIT_MULTIPLIERS[SUNBURST_IMAGE_MODEL]
SOURCE_EDGE = 1536
FOV = 104
MAX_BYTES = 24 * 1024 * 1024
INDEX = "saved_views360"
MAX_VIEWS = 60


class Capture(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    version: Literal[2]
    style: Literal["documentary"]
    source_fov: Literal[104]
    accepted_credits: int = Field(gt=0)
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)
    elevation: float = Field(ge=-12000, le=12000)
    altitude: float = Field(ge=1, le=1500)
    bearing: float = Field(ge=0, lt=360)
    span: float = Field(ge=24, le=30000)
    design: str = Field(pattern=r"^[0-9a-f]{64}$")
    attribution: str = Field(max_length=3000)
    # Six overlapping rectilinear sources, each proposed then existing.
    sizes: list[int] = Field(min_length=COUNT, max_length=COUNT)


class DocumentaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purpose: Literal["documentary_360"] = "documentary_360"
    model: Literal[SUNBURST_IMAGE_MODEL] = SUNBURST_IMAGE_MODEL
    style: Literal["documentary-360"] = STYLE
    project_id: UUID
    capture: Capture
    sources: str = Field(max_length=4 * MAX_BYTES // 3 + 4)

    def validated_sources(self) -> list[bytes]:
        if self.capture.accepted_credits != CREDITS:
            raise HTTPException(409, "The 360° price has changed. Refresh and confirm the new price.")
        data = b64decode(self.sources, validate=True)
        sizes = self.capture.sizes
        if len(data) > MAX_BYTES or sum(sizes) != len(data) or min(sizes) < 100:
            raise HTTPException(422, "Incomplete 360° view")
        frames = []
        offset = 0
        for length in sizes:
            frame = data[offset : offset + length]
            offset += length
            try:
                with Image.open(BytesIO(frame), formats=["JPEG"]) as image:
                    if image.size != (SOURCE_EDGE, SOURCE_EDGE) or not frame.endswith(b"\xff\xd9"):
                        raise ValueError("Frame dimensions")
                    image.load()
            except (OSError, ValueError, Image.DecompressionBombError) as exc:
                raise HTTPException(422, "Invalid 360° source frame") from exc
            frames.append(frame)
        return frames
