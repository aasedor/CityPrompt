"""Reproject the two independent 104-degree image sets into the saved cube viewer."""

from io import BytesIO
import math

import cv2
import numpy as np
from PIL import Image

from app.schemas.documentary360 import COUNT, FOV, Capture

EDIT_EDGE = 1376
CUBE_EDGE = 1024
# Match panoramaCapture.FACES. X east, Y up, -Z north. Image rows point down.
FORWARD = np.array([(0, 0, -1), (1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 1, 0), (0, -1, 0)], np.float32)
UP = np.array([(0, 1, 0)] * 4 + [(0, 0, 1), (0, 0, -1)], np.float32)
RIGHT = np.cross(FORWARD, UP)


def decode_edit(raw: bytes) -> np.ndarray:
    with Image.open(BytesIO(raw), formats=["PNG"]) as image:
        if image.size != (EDIT_EDGE, EDIT_EDGE):
            raise ValueError("Unexpected Documentary output size")
        return np.asarray(image.convert("RGB"))


def project(faces, direction, up, width, height, vertical_fov):
    """Blend only the narrow spherical overlaps. Always sample the same side of the comparison."""
    extent = math.tan(math.radians(vertical_fov / 2))
    source_extent = math.tan(math.radians(FOV / 2))
    half = faces[0].shape[0] / 2
    right = np.cross(direction, up)
    x = ((np.arange(width, dtype=np.float32) + 0.5) * 2 - width) * (extent / height)
    y = ((np.arange(height, dtype=np.float32) + 0.5) * 2 - height) * (extent / height)
    result = np.empty((height, width, 3), dtype=np.uint8)
    # Bound working memory on the image worker. Also handles trihedral corners
    # and both poles without ever projecting a stitched equirectangular raster.
    for start in range(0, height, 96):
        rays = direction + x[None, :, None] * right - y[start : start + 96, None, None] * up
        major = np.max(np.abs(rays), axis=2)
        total = np.zeros_like(major)
        rgb = np.zeros_like(rays)
        for i, source in enumerate(faces):
            z = rays @ FORWARD[i]
            if not (z > major * 0.92).any():
                continue
            scale = half / (source_extent * np.maximum(z, major * 0.92))
            u = (rays @ RIGHT[i]) * scale + half - 0.5
            v = -(rays @ UP[i]) * scale + half - 0.5
            sample = cv2.remap(source, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            # A narrow feather limits ghosting. Weights depend only on the
            # world ray so adjacent faces agree even at the corners.
            weight = np.clip((z / major - 0.92) / 0.08, 0, 1) ** 2
            rgb += sample * weight[:, :, None]
            total += weight
        result[start : start + len(rays)] = np.rint(rgb / total[:, :, None]).astype(np.uint8)
    return result


def jpeg(rgb):
    out = BytesIO()
    Image.fromarray(rgb).save(out, "JPEG", quality=94, subsampling=0)
    return out.getvalue()


def assemble(raw: list[bytes], capture: Capture):
    if len(raw) != COUNT:
        raise ValueError("Incomplete Documentary render")
    yaw = math.radians(capture.bearing)
    pitch = -math.radians(min(58, max(0, 27 * math.log2((capture.altitude + 12) / 14))))
    horizontal = np.array([math.sin(yaw), 0, -math.cos(yaw)], np.float32)
    ahead = horizontal * math.cos(pitch) + UP[0] * math.sin(pitch)
    up = UP[0] * math.cos(pitch) - horizontal * math.sin(pitch)
    frames = [b""] * (COUNT + 1)
    for side in (0, 1):
        faces = [decode_edit(item) for item in raw[side::2]]
        if side == 0:
            frames[0] = jpeg(project(faces, ahead, up, 400, 300, 78))
        for i, (axis, vertical) in enumerate(zip(FORWARD, UP)):
            frames[1 + 2 * i + side] = jpeg(project(faces, axis, vertical, CUBE_EDGE, CUBE_EDGE, 90))
        del faces
    return b"".join(frames), list(map(len, frames))
