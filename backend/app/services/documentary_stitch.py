"""Reproject the two independent 104-degree image sets into the saved cube viewer."""

from io import BytesIO
import math

import cv2
import numpy as np
from PIL import Image

from app.schemas.documentary360 import COUNT, EDITS, FOV, PARTS, SOURCE_EDGE, Capture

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


def decode_source(raw: bytes) -> np.ndarray:
    with Image.open(BytesIO(raw), formats=["JPEG"]) as image:
        if image.size != (SOURCE_EDGE, SOURCE_EDGE):
            raise ValueError("Unexpected camera size")
        return np.asarray(image.convert("RGB"))


def anchor_flat_surfaces(source, edit, mask):
    """Retain the design palette on broad surfaces while keeping texture and shadows."""
    # Large, nearly uniform materials can get different white balances on each
    # face. Measure slowly varying colour on a small grid. Exclude architecture
    # edges, material changes and context from the correction.
    grid = (SOURCE_EDGE // 8, SOURCE_EDGE // 8)
    small = cv2.resize(source, grid, interpolation=cv2.INTER_AREA).astype(np.float32)
    detail = cv2.resize(edit, grid, interpolation=cv2.INTER_AREA).astype(np.float32)
    covered = cv2.resize(mask * 255, grid, interpolation=cv2.INTER_AREA)
    window = np.ones((9, 9), np.uint8)
    spread = (cv2.dilate(small, window) - cv2.erode(small, window)).max(axis=2)
    flat = np.clip((22 - spread) / 16, 0, 1) * (cv2.erode(covered, window) == 255)
    delta = cv2.blur(detail - small, (9, 9))
    # Limit the correction for cast shadows and keep fine grain intact.
    offset = np.clip(delta * 0.92, -36, 36) * flat[:, :, None]
    offset = cv2.resize(cv2.GaussianBlur(offset, (0, 0), 2), (SOURCE_EDGE, SOURCE_EDGE))
    return np.clip(edit - offset, 0, 255).astype(np.uint8)


def proposal_layer(raw: bytes, packed: bytes, source: np.ndarray) -> np.ndarray:
    """Bound the provider to the inside of the visible proposal, never its backdrop."""
    design = np.unpackbits(np.frombuffer(packed, np.uint8)).reshape(SOURCE_EDGE, SOURCE_EDGE)
    distance = cv2.distanceTransform(design, cv2.DIST_L2, 3)
    # Taper inwards only. A context texel and the first silhouette texel
    # remain source pixels even with bilinear sampling near the boundary.
    # An all-design view (e.g. ground) has infinite distance to context.
    alpha = (np.clip(distance - 1.5, 0, 3) * 85).astype(np.uint8)
    pixels = cv2.resize(decode_edit(raw), (SOURCE_EDGE, SOURCE_EDGE), interpolation=cv2.INTER_LINEAR)
    return np.dstack((anchor_flat_surfaces(source, pixels, design), alpha))


def registration_offset(source: np.ndarray, photo: np.ndarray) -> tuple[float, float]:
    """Estimate a single translation from repeatable corners. Never deform individual buildings."""
    grid = (source.shape[1] // 2, source.shape[0] // 2)
    a, b = (
        cv2.cvtColor(cv2.resize(x, grid, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
        for x in (source, photo)
    )
    points = cv2.goodFeaturesToTrack(a, maxCorners=650, qualityLevel=0.025, minDistance=10, blockSize=5)
    if points is None or len(points) < 24:
        return 0.0, 0.0
    matched, status, error = cv2.calcOpticalFlowPyrLK(a, b, points, None, winSize=(23, 23), maxLevel=3)
    back, ok, _ = cv2.calcOpticalFlowPyrLK(b, a, matched, None, winSize=(23, 23), maxLevel=3)
    valid = (status > 0) & (ok > 0) & (error < 32) & (np.linalg.norm(back - points, axis=2) < 1.5)
    shifts = 2 * (matched - points)[valid]
    if len(shifts) < max(24, len(points) * 0.18):
        return 0.0, 0.0
    offset = np.median(shifts, axis=0)
    # Keep corrections within the spare lens overlap. Reject local motion,
    # repeated windows with conflicting matches and tiny subpixel changes.
    consensus = np.linalg.norm(shifts - offset, axis=1) < 12
    if (
        consensus.mean() < 0.60
        or np.ptp(points[valid][consensus], axis=0).max() < grid[0] / 4
        or not 3 <= np.linalg.norm(offset) <= SOURCE_EDGE * 0.08
    ):
        return 0.0, 0.0
    return float(offset[0]), float(offset[1])


def scene_layer(raw: bytes, source: np.ndarray, packed: bytes | None) -> np.ndarray:
    """Use the paid photograph on tiles too. Suppress large, unregistered replacements."""
    pixels = cv2.resize(decode_edit(raw), (SOURCE_EDGE, SOURCE_EDGE), interpolation=cv2.INTER_LINEAR)
    dx, dy = registration_offset(source, pixels)
    if dx or dy:
        # Keep source pixels where a translated photograph no longer has coverage.
        transform = np.float32([[1, 0, -dx], [0, 1, -dy]])
        pixels = cv2.warpAffine(
            pixels, transform, (SOURCE_EDGE, SOURCE_EDGE), dst=source.copy(), borderMode=cv2.BORDER_TRANSPARENT
        )
    # Compare layout at a coarser scale than the new textures. A blank wall
    # becoming blue water or a roof cutting across a lawn can disagree even
    # in the centre of a face, where the overlap test has no second opinion.
    grid = (SOURCE_EDGE // 6,) * 2
    native = cv2.resize(source, grid, interpolation=cv2.INTER_AREA).astype(np.float32)
    photo = cv2.resize(pixels, grid, interpolation=cv2.INTER_AREA).astype(np.float32)
    # Compare a neighbourhood, not individual features such as a newly
    # resolved car window. A per-pixel cutoff leaves holes in parked cars.
    delta = cv2.blur(photo - native, (11, 11))
    light = np.abs(delta.mean(axis=2))
    chroma = np.ptp(delta, axis=2)
    agreement = np.minimum(np.clip((100 - light) / 30, 0, 1), np.clip((62 - chroma) / 25, 0, 1))
    # Keep the native sky consistent across the zenith and horizon. A sky
    # backdrop has near-zero contrast and a pale blue camera colour. Never
    # use the other side as a reference, even on seemingly shared streets.
    window = np.ones((3, 3), np.uint8)
    spread = (cv2.dilate(native, window) - cv2.erode(native, window)).max(axis=2)
    sky = (native[:, :, 2] > 240) & (native[:, :, 0] > 213) & (native[:, :, 2] > native[:, :, 0] + 6)
    sky &= spread < 7
    if packed is not None:
        # A mask still assigns material anchors. It no longer cuts all of
        # the existing streets and buildings out of the paid photograph.
        design = np.unpackbits(np.frombuffer(packed, np.uint8)).reshape(SOURCE_EDGE, SOURCE_EDGE)
        pixels = anchor_flat_surfaces(source, pixels, design)
    weight = cv2.GaussianBlur(cv2.erode(agreement, window), (5, 5), 0.85)
    alpha = cv2.resize(weight, (SOURCE_EDGE, SOURCE_EDGE))
    # Resolve the outline at capture resolution so that a small lamp or
    # parapet doesn't get a square of differently coloured sky around it.
    nearby = cv2.resize(cv2.dilate(sky.astype(np.uint8), window, iterations=3), (SOURCE_EDGE, SOURCE_EDGE))
    r, g, b = cv2.split(source)
    backdrop = (nearby > 0) & (b > 240) & (r > 213) & (cv2.subtract(b, r) > 6) & (g > 225)
    if packed is not None:
        # The edit can move a thin roof support into adjacent sky. Reject
        # sky-coloured edits on the design there, including antialiased edges.
        # Use the native camera silhouette, independently on each face.
        edge = cv2.dilate(backdrop.astype(np.uint8), window, iterations=12)
        pr, pg, pb = cv2.split(pixels)
        visible_design = (edge > 0) & (design > 0) & ~backdrop
        blue_sky = (pb > 180) & (pg > 145) & (cv2.subtract(pb, pr) > 8)
        lost_detail = (cv2.subtract(pb, b) > 35) | (cv2.subtract(pg, g) > 40)
        alpha[visible_design & blue_sky & lost_detail] = 0
    alpha[backdrop] = 0
    return np.dstack((pixels, np.rint(255 * alpha).astype(np.uint8)))


# Tangent of the half overlap (7 degrees). Leave space on each side
# of the candidate path for a colour ramp before running out of image.
OVERLAP = math.tan(math.radians((FOV - 90) / 2))
PATH_LIMIT = 0.09


def seam_paths(layers):
    """Find a continuous low-disagreement path for each difficult shared edge."""
    paths = [[] for _ in layers]
    # Directions on the common tangent plane are a + b + x*(b-a) + y*(aÃ—b).
    # Stay inside both lenses with room for a soft transition on either side.
    x = np.linspace(-PATH_LIMIT, PATH_LIMIT, 101, dtype=np.float32)
    y = np.linspace(-1, 1, 513, dtype=np.float32)
    half = layers[0].shape[0] / 2
    focal = half / math.tan(math.radians(FOV / 2))
    for i, a in enumerate(FORWARD):
        for j in range(i + 1, len(layers)):
            b = FORWARD[j]
            if a @ b:
                continue
            along = np.cross(a, b)
            rays = a + b + (b - a) * x[None, :, None] + along * y[:, None, None]
            samples = []
            for k in (i, j):
                scale = focal / (rays @ FORWARD[k])
                u = half - 0.5 + (rays @ RIGHT[k]) * scale
                v = half - 0.5 - (rays @ UP[k]) * scale
                samples.append(cv2.remap(layers[k], u, v, cv2.INTER_LINEAR))
            left, right = samples
            delta = cv2.absdiff(left, right)[:, :, :3].mean(axis=2, dtype=np.float32)
            delta[np.minimum(left[:, :, 3], right[:, :, 3]) < 128] = 0
            if np.mean(delta > 44) < 0.025:
                continue  # A broad feather is better on lawn or sky.
            # Penalize mismatches in a strip, so the cut favours whole windows,
            # piers and railings over a few isolated matching pixels.
            cost = cv2.blur(delta, (9, 5)) + 280 * x**2
            steps = np.empty_like(cost, dtype=np.int8)
            for row in range(1, len(y)):
                prev = np.pad(cost[row - 1], 1, constant_values=np.inf)
                options = np.array([prev[:-2] + 3, prev[1:-1], prev[2:] + 3])
                steps[row] = options.argmin(axis=0) - 1
                cost[row] += options.min(axis=0)
            col = int(cost[-1].argmin())
            if cost[-1, col] / len(y) > 72:
                continue  # No reliable route. Keep the structural fallback.
            path = np.empty_like(y)
            for row in range(len(y) - 1, -1, -1):
                path[row] = x[col]
                if row:
                    col += int(steps[row, col])
            # Smooth out inconsistent lighting independently of the sharp
            # transition across the objects. Never sample outside the design.
            bias = np.clip(right[:, :, :3].astype(np.float32) - left[:, :, :3], -105, 105)
            bias[np.minimum(left[:, :, 3], right[:, :, 3]) < 255] = 0
            bias = cv2.GaussianBlur(bias, (0, 0), 2.3, sigmaY=1.3)
            paths[i].append((b, along, path, bias))
            paths[j].append((a, along, -path, -bias[:, ::-1]))
    return paths


def apply_seams(rays, z, weight, paths, colour):
    """Change only the local paid sample and its weight. Leave the native mask intact."""
    for neighbour, along, path, bias in paths:
        other = rays @ neighbour
        denom = np.maximum(z + other, 1e-6)
        offset = (other - z) / denom
        height = (2 * (rays @ along)) / denom
        # Return to the common spherical feather before reaching a third
        # camera. Both sides sample the same path, even across output faces.
        clearance = 1 - np.abs(height) - np.abs(offset)
        inside = (z > 0) & (other > 0) & (np.abs(offset) < OVERLAP) & (clearance > 0)
        if not inside.any():
            continue
        h = height[inside]
        row = (h + 1) * 0.5 * (len(path) - 1)
        centre = np.interp(row, np.arange(len(path)), path)
        t = np.clip(0.5 + (centre - offset[inside]) / 0.031, 0, 1)
        mix = np.clip(clearance[inside] / 0.20, 0, 1)
        cols = (offset / PATH_LIMIT + 1) * 0.5 * (bias.shape[1] - 1)
        rows = (height + 1) * 0.5 * (len(path) - 1)
        correction = cv2.remap(bias, cols, rows, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[inside]
        fade = np.clip((0.118 - np.abs(offset[inside])) / 0.052, 0, 1)
        colour[inside] += correction * (mix * fade * 0.5)[:, None]
        weight[inside] += mix * (t * t * (3 - 2 * t) - weight[inside])


def project(faces, direction, up, width, height, vertical_fov, *, layers=None, paths=None):
    """Use one continuous world-ray function for the viewer, corners, poles and thumbnail."""
    extent = math.tan(math.radians(vertical_fov / 2))
    source_extent = math.tan(math.radians(FOV / 2))
    half = faces[0].shape[0] / 2
    right = np.cross(direction, up)
    x = ((np.arange(width, dtype=np.float32) + 0.5) * 2 - width) * (extent / height)
    y = ((np.arange(height, dtype=np.float32) + 0.5) * 2 - height) * (extent / height)
    result = np.empty((height, width, 3), dtype=np.uint8)
    # Exclude the last few source texels. The full 104Â° coverage gives
    # roughly 13Â° of useful overlap, including across the sky and ground.
    start_ratio = (1 + 2 / half) / source_extent
    if layers is not None and paths is None:
        paths = seam_paths(layers)
    for start in range(0, height, 96):
        rays = direction + x[None, :, None] * right - y[start : start + 96, None, None] * up
        major = np.max(np.abs(rays), axis=2)
        total = np.zeros_like(major)
        rgb = np.zeros_like(rays)
        if layers is not None:
            paid_total = np.zeros_like(major)
            paid = np.zeros_like(rays)
            energy = np.zeros_like(major)
            visibility = np.ones_like(major)
        for i, source in enumerate(faces):
            z = rays @ FORWARD[i]
            ratio = z / major
            if not (ratio > start_ratio).any():
                continue
            scale = half / (source_extent * np.maximum(z, major * start_ratio))
            u = (rays @ RIGHT[i]) * scale + half - 0.5
            v = -(rays @ UP[i]) * scale + half - 0.5
            sample = cv2.remap(source, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            # A smooth taper with zero slope at either end keeps colour
            # continuous when the dominant cube face changes.
            t = np.clip(1 - np.log(np.maximum(ratio, start_ratio)) / math.log(start_ratio), 0, 1)
            weight = t * t * (3 - t)
            rgb += sample * weight[:, :, None]
            total += weight
            if layers is not None:
                rgba = cv2.remap(layers[i], u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                colour = rgba[:, :, :3].astype(np.float32)
                # Veto edits where another overlapping camera sees context.
                # Fade in the veto only at the outer edge of its lens.
                visibility = np.minimum(
                    visibility,
                    np.maximum(rgba[:, :, 3] / np.float32(255), 1 - 64 * weight),
                )
                apply_seams(rays, z, weight, paths[i], colour)
                paid_total += weight
                paid += colour * weight[:, :, None]
                energy += np.einsum("ijk,ijk->ij", colour, colour) * weight
        rgb /= total[:, :, None]
        if layers is not None:
            paid /= paid_total[:, :, None]
            # A wide fade alone doubles mullions when edits disagree. Use
            # the registered 3D detail on those rays. All samples come
            # from the same side of the comparison.
            variance = np.maximum(0, energy / paid_total - np.einsum("ijk,ijk->ij", paid, paid)) / 3
            confidence = 1 / (1 + (variance / (64 * 64)) ** 4)
            rgb += (paid - rgb) * (visibility * confidence)[:, :, None]
        result[start : start + len(rays)] = np.rint(np.clip(rgb, 0, 255)).astype(np.uint8)
    return result


def jpeg(rgb):
    out = BytesIO()
    Image.fromarray(rgb).save(out, "JPEG", quality=94, subsampling=0)
    return out.getvalue()


CONTEXT_FOV = 132


def wider_references(sources: list[bytes], *, side: int = 0) -> list[bytes]:
    """Same centre, axes and scene as each edit. Never share content between spheres."""
    faces = [decode_source(source) for source in sources[side:COUNT:2]]
    return [jpeg(project(faces, axis, vertical, 896, 896, CONTEXT_FOV)) for axis, vertical in zip(FORWARD, UP)]


def assemble(raw: list[bytes], capture: Capture, sources: list[bytes]):
    tiles = capture.context == "wide-tiles-1"
    if len(raw) != (COUNT if tiles else EDITS) or len(sources) != PARTS:
        raise ValueError("Incomplete Documentary render")
    yaw = math.radians(capture.bearing)
    pitch = -math.radians(min(58, max(0, 27 * math.log2((capture.altitude + 12) / 14))))
    horizontal = np.array([math.sin(yaw), 0, -math.cos(yaw)], np.float32)
    ahead = horizontal * math.cos(pitch) + UP[0] * math.sin(pitch)
    up = UP[0] * math.cos(pitch) - horizontal * math.sin(pitch)
    frames = [b""] * (COUNT + 1)
    for side in (0, 1):
        faces = [decode_source(item) for item in sources[side:COUNT:2]]
        layers = paths = None
        if tiles:
            layers = [
                scene_layer(raw[2 * i + side], face, None if side else sources[COUNT + i])
                for i, face in enumerate(faces)
            ]
        elif side == 0:
            layers = [proposal_layer(item, sources[COUNT + i], faces[i]) for i, item in enumerate(raw)]
        if layers:
            paths = seam_paths(layers)
        if side == 0:
            frames[0] = jpeg(project(faces, ahead, up, 400, 300, 78, layers=layers, paths=paths))
        for i, (axis, vertical) in enumerate(zip(FORWARD, UP)):
            pixels = project(faces, axis, vertical, CUBE_EDGE, CUBE_EDGE, 90, layers=layers, paths=paths)
            frames[1 + 2 * i + side] = jpeg(pixels)
        del faces, layers
    return b"".join(frames), list(map(len, frames))
