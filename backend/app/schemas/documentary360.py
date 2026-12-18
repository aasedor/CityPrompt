"""Wire contract for one confirmed, paired Documentary panorama."""

from base64 import b64decode
from io import BytesIO
from typing import Final, Literal
from uuid import UUID

from fastapi import HTTPException
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field

from app.core.image_models import SUNBURST_IMAGE_MODEL, OPENAI_IMAGE_CREDIT_MULTIPLIERS

STYLE: Final = "documentary-360"
DIRECTIONS = ("north", "east", "south", "west", "up", "down")
EDITS = len(DIRECTIONS)
COUNT = EDITS * 2  # Paired source frames. Full-scene mode renders both sides.
# Same per-edit price as the standard photographic Sunburst image option.
CREDITS = EDITS * 13 * OPENAI_IMAGE_CREDIT_MULTIPLIERS[SUNBURST_IMAGE_MODEL]
SOURCE_EDGE = 1536
MASK_BYTES = SOURCE_EDGE * SOURCE_EDGE // 8
PARTS = COUNT + EDITS
OVERHEAD_EDGE = 1024
FOV = 104
MAX_BYTES = 24 * 1024 * 1024
INDEX = "saved_views360"
MAX_VIEWS = 60

Context = Literal["wide-overhead-1", "wide-tiles-1"] | None


def quote(context: Context) -> tuple[int, int]:
    """Return the number of edits and total app credits for the confirmed mode."""
    return (COUNT, 2 * CREDITS) if context == "wide-tiles-1" else (EDITS, CREDITS)


class Capture(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    version: Literal[3]
    style: Literal["documentary"]
    source_fov: Literal[104]
    accepted_credits: int = Field(gt=0)
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)
    elevation: float = Field(ge=-12000, le=12000)
    altitude: float = Field(ge=20, le=80)
    bearing: float = Field(ge=0, lt=360)
    span: float = Field(ge=24, le=30000)
    design: str = Field(pattern=r"^[0-9a-f]{64}$")
    attribution: str = Field(max_length=3000)
    # Six proposed/existing JPEG pairs, then six packed visibility masks in the same axis order.
    # Optional, explicitly confirmed 360-only context. Never part of the viewer cube.
    context: Context = None
    sizes: list[int] = Field(min_length=PARTS, max_length=PARTS + 1)


class DocumentaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purpose: Literal["documentary_360"] = "documentary_360"
    model: Literal["gpt-image-2.6-sunburst"] = SUNBURST_IMAGE_MODEL
    style: Literal["documentary-360"] = STYLE
    project_id: UUID
    capture: Capture
    sources: str = Field(max_length=4 * MAX_BYTES // 3 + 4)

    def validated_sources(self) -> list[bytes]:
        if self.capture.accepted_credits != quote(self.capture.context)[1]:
            raise HTTPException(409, "The 360° price has changed. Refresh and confirm the new price.")
        data = b64decode(self.sources, validate=True)
        sizes = self.capture.sizes
        if len(data) > MAX_BYTES or sum(sizes) != len(data) or min(sizes) < 100:
            raise HTTPException(422, "Incomplete 360° view")
        frames = []
        offset = 0
        if len(sizes) != PARTS + int(self.capture.context == "wide-overhead-1"):
            raise HTTPException(422, "Mismatched 360° reference count")
        if sizes[COUNT:PARTS] != [MASK_BYTES] * EDITS:
            raise HTTPException(422, "Invalid design mask dimensions")

        def validate_jpeg(frame: bytes, edge: int) -> None:
            try:
                with Image.open(BytesIO(frame), formats=["JPEG"]) as image:
                    if image.size != (edge, edge) or not frame.endswith(b"\xff\xd9"):
                        raise ValueError("Frame dimensions")
                    image.load()
            except (OSError, ValueError, Image.DecompressionBombError) as exc:
                raise HTTPException(422, "Invalid 360° source frame") from exc

        for length in sizes[:COUNT]:
            frame = data[offset : offset + length]
            offset += length
            validate_jpeg(frame, SOURCE_EDGE)
            frames.append(frame)
        end = offset + EDITS * MASK_BYTES
        masks = [data[i : i + MASK_BYTES] for i in range(offset, end, MASK_BYTES)]
        if not any(mask.strip(b"\x00") for mask in masks):
            raise HTTPException(
                422,
                "No visible proposal at this camera. Move the camera or add a design.",
            )
        parts = frames + masks
        if self.capture.context == "wide-overhead-1":
            validate_jpeg(data[end:], OVERHEAD_EDGE)
            parts.append(data[end:])
        return parts
