"""The real image queue and viewer packaging with in-memory S3 and a non-billable HTTP double."""

import asyncio
import base64
from io import BytesIO
import json
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException
import httpx
import numpy as np
from PIL import Image
import pytest
from sqlalchemy import select

from app.api.v1 import views360 as views, render_attempts as api
from app.models.models import Project, RenderAuditLog, User
from app.models.render_attempt import RenderAttempt
from app.schemas.documentary360 import (
    Capture,
    DocumentaryRequest,
    COUNT,
    CREDITS,
    EDITS,
    INDEX,
    MASK_BYTES,
    MAX_VIEWS,
)
from app.services import (
    documentary360 as worker,
    documentary_stitch as stitch,
    render_attempts as jobs,
)
from tests.test_render_attempts import isolated as queue_fixture, execute, submit as submit_ordinary  # noqa: F401


def image(edge, colour, fmt="JPEG"):
    stream = BytesIO()
    Image.new("RGB", (edge, edge), colour).save(stream, fmt)
    return stream.getvalue()


@pytest.fixture
def package():
    frames = [image(1536, (i * 12, 66, 98)) for i in range(COUNT)]
    frames.extend([b"\xff" * MASK_BYTES] * EDITS)
    return dict(
        version=3,
        longitude=-114,
        latitude=51,
        elevation=1032,
        altitude=20,
        span=400,
        bearing=315,
        style="documentary",
        design="2" * 64,
        attribution="Google Maps",
        accepted_credits=CREDITS,
        source_fov=104,
        sizes=list(map(len, frames)),
    ), b"".join(frames)


def request(info, data):
    return DocumentaryRequest(
        project_id=uuid4(),
        capture=Capture.model_validate(info),
        sources=base64.b64encode(data).decode(),
    )


def test_capture_height_range(package):
    from pydantic import ValidationError

    info, _ = package
    for height in (20, 52.5, 80):
        assert Capture.model_validate({**info, "altitude": height}).altitude == height
    for height in (7, 19.99, 80.01, 1500):
        with pytest.raises(ValidationError, match="altitude"):
            Capture.model_validate({**info, "altitude": height})


def test_malformed_frames_never_enter_the_queue(package):
    info, data = package
    wrong = image(400, "red")
    for sizes, raw in [
        (info["sizes"], data[:-1]),
        (info["sizes"], b"XX" + data[2:]),
        ([len(wrong), *info["sizes"][1:]], wrong + data[info["sizes"][0] :]),
    ]:
        with pytest.raises(HTTPException) as failure:
            request(dict(info, sizes=sizes), raw).validated_sources()
        assert failure.value.status_code == 422


def test_overhead_and_explicit_mode_must_match_before_billing(package):
    info, source = package
    for mode, extra in [
        (None, image(1024, "red")),
        ("wide-overhead-1", b""),
        ("wide-overhead-1", image(512, "blue")),
        ("wide-overhead-1", b"x" * 1000),
    ]:
        sizes = info["sizes"] + ([len(extra)] if extra else [])
        with pytest.raises(HTTPException) as failure:
            request(dict(info, context=mode, sizes=sizes), source + extra).validated_sources()
        assert failure.value.status_code == 422


def test_empty_or_wrong_size_masks_fail_before_billing(package):
    info, data = package
    sizes = list(info["sizes"])
    sizes[-1] -= 1
    with pytest.raises(HTTPException, match="mask"):
        request(dict(info, sizes=sizes), data[:-1]).validated_sources()
    n = MASK_BYTES * EDITS
    with pytest.raises(HTTPException, match="visible proposal"):
        request(info, data[:-n] + bytes(n)).validated_sources()


def test_mask_preserves_native_context_and_disagreement_restores_geometry():
    # Map-coloured background and edits crossing the north/east seam.
    source = np.full((128, 128, 3), (75, 85, 95), np.uint8)
    faces = [source] * EDITS
    layers = [np.full((128, 128, 4), (200, 170, 150, 255), np.uint8) for _ in faces]
    ahead = (stitch.FORWARD[0] + stitch.FORWARD[1]) / np.sqrt(np.float32(2))

    def sample():
        return stitch.project(faces, ahead, stitch.UP[0], 129, 129, 70, layers=layers)

    assert np.all(sample() == [200, 170, 150])
    layers[0][:, :, 3] = 0
    assert np.all(sample()[64, 64] == source[0, 0])
    layers[0][:] = [0, 0, 0, 255]
    layers[1][:] = [255, 255, 255, 255]
    assert np.max(np.abs(sample()[64, 64].astype(int) - source[0, 0])) <= 1
    for layer in layers:
        layer[:, :, 3] = 0
    assert np.array_equal(sample(), stitch.project(faces, ahead, stitch.UP[0], 129, 129, 70))


def test_join_avoids_a_disputed_window_and_shares_one_path_between_faces():
    # Identical walls, except one edit places a bright window across the
    # geometrical north/east boundary. The path should pass beside it.
    layers = [np.full((512, 512, 4), (80, 80, 80, 255), np.uint8) for _ in range(EDITS)]
    layers[0][:, 440:472, :3] = 245
    paths = stitch.seam_paths(layers)
    east, along, path, _ = next(p for p in paths[0] if np.array_equal(p[0], stitch.FORWARD[1]))
    other = next(p for p in paths[1] if np.array_equal(p[0], stitch.FORWARD[0]))
    assert abs(path[256]) > 0.03
    assert np.array_equal(path, -other[2])
    assert np.array_equal(along, other[1])
    a = stitch.FORWARD[0]
    pos = np.linspace(-0.10, 0.10, 101, dtype=np.float32)
    rays = (a + east + pos[:, None] * (east - a))[None, :, :]
    weights = []
    for i in (0, 1):
        weight = np.ones(rays.shape[:2], np.float32)
        stitch.apply_seams(rays, rays @ stitch.FORWARD[i], weight, paths[i], np.zeros_like(rays))
        weights.append(weight)
    assert np.allclose(weights[0] + weights[1], 1.0)
    assert np.all(np.diff(weights[0]) <= 1e-6)
    # Never route a provider sample into the sky, even with a precomputed path.
    for layer in layers:
        layer[:, :, 3] = 0
    sky = [np.full((512, 512, 3), (190, 210, 230), np.uint8)] * EDITS
    forward = (a + east) / np.sqrt(np.float32(2))
    got = stitch.project(sky, forward, stitch.UP[0], 129, 129, 80, layers=layers, paths=paths)
    np.testing.assert_array_equal(got, stitch.project(sky, forward, stitch.UP[0], 129, 129, 80))


def test_lawn_lighting_does_not_depend_on_the_cube_face():
    edge = stitch.SOURCE_EDGE
    mask = np.ones((edge, edge), np.uint8)
    source = np.full((edge, edge, 3), (90, 112, 66), np.uint8)
    left = np.full_like(source, (104, 115, 50))
    right = np.full_like(source, (65, 94, 33))
    # Same surface, different exposure. Preserve fine texture and the palette.
    left[::2] += 5
    a = stitch.anchor_flat_surfaces(source, left, mask)
    b = stitch.anchor_flat_surfaces(source, right, mask)
    assert np.max(np.abs(a.mean(axis=(0, 1)) - b.mean(axis=(0, 1)))) < 5
    assert np.all(a[500, 500] - a[501, 500] == 5)


def test_provider_colour_cannot_escape_visible_proposal():
    source = np.full((1536, 1536, 3), 65, np.uint8)
    mask = np.zeros(source.shape[:2], np.uint8)
    mask[:, 768:] = 1
    layer = stitch.proposal_layer(image(stitch.EDIT_EDGE, "red", "PNG"), np.packbits(mask).tobytes(), source)
    assert layer[:, :769, 3].max() == 0
    assert layer[:, 780:, 3].min() == 255
    result = stitch.project([source] * 6, stitch.FORWARD[0], stitch.UP[0], 128, 128, 70, layers=[layer] * 6)
    assert np.all(result[:, :64] == 65)
    assert np.all(result[:, 65:, 0] > 170)


def test_scene_registration_requires_repeatable_distributed_features():
    native = np.full((1536, 1536, 3), 225, np.uint8)
    assert stitch.registration_offset(native, native) == (0, 0)
    rng = np.random.default_rng(12)
    for y, x in rng.integers(100, 1380, (170, 2)):
        native[y : y + 20, x : x + 20] = 30
    shifted = np.roll(native, (42, -14), axis=(0, 1))
    np.testing.assert_allclose(stitch.registration_offset(native, shifted), (-14, 42), atol=1)
    assert stitch.registration_offset(native, native) == (0, 0)


def test_full_scene_renders_the_map_even_outside_design_but_resists_large_replacements():
    src = np.full((1536, 1536, 3), (152, 154, 152), np.uint8)
    src[:256] = [234, 245, 255]  # uniform sky
    photo = np.full((stitch.EDIT_EDGE, stitch.EDIT_EDGE, 3), (135, 140, 147), np.uint8)
    photo[:, 900:] = [32, 105, 198]  # conspicuous blue replacement of grey pavement
    raw = BytesIO()
    Image.fromarray(photo).save(raw, "PNG")
    for mask in (None, bytes(MASK_BYTES)):
        layer = stitch.scene_layer(raw.getvalue(), src, mask)
        assert tuple(layer[700, 500]) == (135, 140, 147, 255)
        assert layer[120, 500, 3] == layer[700, 1200, 3] == 0


def test_scene_layer_keeps_thin_roof_posts_when_edit_draws_sky_in_their_place():
    edge = stitch.SOURCE_EDGE
    source = np.full((edge, edge, 3), (234, 245, 255), np.uint8)
    source[500:800, 740:746] = [188, 99, 42]
    design = np.zeros((edge, edge), np.uint8)
    design[500:800, 740:746] = 1
    raw = BytesIO()
    Image.new("RGB", (stitch.EDIT_EDGE, stitch.EDIT_EDGE), (188, 210, 248)).save(raw, "PNG")
    result = stitch.scene_layer(raw.getvalue(), source, np.packbits(design).tobytes())
    assert not result[500:800, 740:746, 3].any()


def test_spherical_projection_preserves_orientation_and_seams_at_all_edges():
    # Encode world direction into RGB in each overlapping source. Check
    # every pixel against the analytic 90-degree target including poles.
    def rays(i, edge, extent):
        k = ((np.arange(edge) + 0.5) / edge * 2 - 1) * extent
        v = stitch.FORWARD[i] + k[None, :, None] * stitch.RIGHT[i] - k[:, None, None] * stitch.UP[i]
        return np.rint(127 + 125 * v / np.linalg.norm(v, axis=2)[:, :, None]).astype(np.uint8)

    sources = [rays(i, 256, np.tan(np.deg2rad(52))) for i in range(6)]
    for i in range(6):
        actual = stitch.project(sources, stitch.FORWARD[i], stitch.UP[i], 128, 128, 90)
        assert np.abs(actual.astype(int) - rays(i, 128, 1)).max() <= 2


@pytest.fixture
async def gallery(queue_fixture, monkeypatch, package):  # noqa: F811
    f = queue_fixture
    # Exercise the lower-priced opt-out mode as well as the full-scene default.
    f.settings.documentary_360_tiles_enabled = False
    f.info, f.raw = package
    f.legacy = {
        "id": str(uuid4()),
        "style": "isometric",
        "version": 1,
        "sizes": [100] * 61,
    }
    async with f.sessions() as db:
        project = await db.get(Project, f.project.id)
        project.metadata_ = {INDEX: [f.legacy], "other_data": 123}
        await db.commit()
    monkeypatch.setattr(views, "get_settings", lambda: f.settings)
    monkeypatch.setattr(worker, "get_settings", lambda: f.settings)
    monkeypatch.setattr(worker, "write_evidence", f.write)
    f.availability = AsyncMock(return_value={"models": [{"id": "gpt-image-2.6-sunburst", "available": True}]})
    monkeypatch.setattr(worker, "get_image_model_availability", f.availability)
    f.store = Mock()
    monkeypatch.setattr(worker, "store_frames", f.store)
    f.calls = []
    f.fail = False
    originals = [base64.b64encode(image(stitch.EDIT_EDGE, colour, "PNG")).decode() for colour in ("#ff0000", "#0000ff")]

    async def post(_client, url, *, data, files):
        assert url == "https://api.openai.com/v1/images/edits"
        assert data["model"] == "gpt-image-2.6-sunburst" and data["n"] == "1"
        assert set(data) == {"model", "n", "quality", "output_format", "size", "prompt"}
        tiles = f.info.get("context") == "wide-tiles-1"
        if isinstance(files, list):
            names = ["source.jpg", "wide.jpg"] + ([] if tiles else ["overhead.jpg"])
            assert [k for k, _ in files] == ["image[]"] * len(names)
            assert [part[0] for k, part in files] == names
            if not tiles:
                assert files[2][1][1] == f.overhead
            wide = Image.open(BytesIO(files[1][1][1]))
            assert wide.size == (896, 896)
            target = Image.open(BytesIO(files[0][1][1]))
            assert np.max(np.abs(np.array(wide.getpixel((448, 448)), int) - target.getpixel((768, 768)))) <= 3
            files = dict([files[0]])
        else:
            assert list(files) == ["image[]"]
        assert "isometric" not in data["prompt"].lower()
        index = round(Image.open(BytesIO(files["image[]"][1])).getpixel((1, 1))[0] / 12)
        base = worker.instruction(index, bool(f.info.get("context")), tiles=tiles)
        if tiles and f.settings.documentary_360_geography_enabled and index in (6, 7):
            assert data["prompt"].startswith(base) and "commercial building" in data["prompt"]
        else:
            assert data["prompt"] == base
        f.calls.append(index)
        if tiles:
            assert "including the Google 3D tiles" in data["prompt"]
            assert ("Existing conditions only" in data["prompt"]) == bool(index % 2)
            assert "overhead" not in data["prompt"] and "Image 3" not in data["prompt"]
            output = image(stitch.EDIT_EDGE, (index * 12, 86, 108), "PNG")
            return httpx.Response(200, json={"data": [{"b64_json": base64.b64encode(output).decode()}]})
        if f.fail and index == 2:
            return httpx.Response(429)
        return httpx.Response(
            200,
            json={
                "data": [{"b64_json": originals[index % 2]}],
                "usage": {"total_tokens": 43},
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", post)

    async def session():
        async with f.sessions() as db:
            yield db

    # Match the application's shared request session for authenticated users.
    async def auth_in_db(db=Depends(views.get_db)):
        return await db.get(User, f.user.id)

    app = FastAPI()
    app.include_router(views.router, prefix="/projects")
    app.include_router(api.router, prefix="/render")
    app.dependency_overrides[views.get_db] = session
    app.dependency_overrides[views.require_auth] = auth_in_db
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://local.test") as client:
        f.client = client
        f.url = f"/projects/{f.project.id}/views360"
        f.key = str(uuid4())

        async def submit(**changes):
            return await client.put(
                f.url + "/" + f.key,
                data={"manifest": json.dumps({**f.info, **changes})},
                files={"frames": ("frames.bin", f.raw, "application/octet-stream")},
            )

        f.submit = submit
        yield f


@pytest.mark.asyncio
@pytest.mark.parametrize("contextual", [False, True])
async def test_confirmed_render_is_paid_once_and_reopens_alongside_legacy(gallery, contextual):
    f = gallery
    if contextual:
        f.overhead = image(1024, "orange")
        f.raw += f.overhead
        f.info.update(context="wide-overhead-1", sizes=[*f.info["sizes"], len(f.overhead)])
        assert (await f.submit()).status_code == 409
        f.settings.documentary_360_context_enabled = True
    status = (await f.client.get(f.url + "/render-status")).json()
    if contextual:
        assert status.pop("context") == "wide-overhead-1"
    from app.api.v1.render import _MODEL_TOKEN_COST

    assert CREDITS == EDITS * _MODEL_TOKEN_COST["gpt-image-2.6-sunburst"]
    assert status == {"enabled": True, "credits": 156, "edits": 6, "latest": None}
    first, duplicate = await asyncio.gather(f.submit(), f.submit())
    assert first.status_code == duplicate.status_code == 202, first.text
    assert first.json() == duplicate.json()
    assert (await f.submit(bearing=10)).status_code == 409
    assert not f.calls and (await f.client.get(f.url)).json() == [f.legacy]
    assert (await f.client.get(f.url + "/render-status")).json()["latest"]["status"] == "queued"
    async with f.sessions() as db:
        attempt = await db.scalar(select(RenderAttempt))
    await asyncio.gather(execute(f, attempt), execute(f, attempt))
    status = (await f.client.get(f.url + "/render-status")).json()["latest"]
    assert status["status"] == "completed", status
    assert sorted(f.calls) == list(range(0, COUNT, 2))
    assert (await f.submit()).json() == status
    assert (await f.client.get(f"/render/direct-3d-attempts?project_id={f.project.id}")).json() == []
    assert (await f.client.get(f"/render/direct-3d-attempts/{attempt.id}/result")).status_code == 409
    saved, legacy = (await f.client.get(f.url)).json()
    assert legacy == f.legacy
    assert ("context" in saved) == contextual
    expected = request(f.info, f.raw).model_dump(mode="json", exclude_none=True)
    expected["project_id"] = str(f.project.id)
    assert attempt.request_sha256 == jobs.revision_sha256(expected)
    assert saved["id"] == status["id"] and saved["style"] == "documentary" and saved["version"] == 3
    assert saved["attribution"] == f.info["attribution"] and saved["bearing"] == f.info["bearing"]
    f.store.assert_called_once()
    prefix, package, thumb = f.store.call_args.args
    assert saved["frames_url"] == "/api/v1/files/" + prefix + ".bin"
    assert len(saved["sizes"]) == 13 and sum(saved["sizes"]) == len(package)
    assert thumb == saved["sizes"][0]
    offset = 0
    for i, size in enumerate(saved["sizes"]):
        frame = Image.open(BytesIO(package[offset : offset + size]))
        assert frame.size == ((400, 300) if not i else (1024, 1024))
        # Thumbnail comes from the proposed paid render. Existing never borrows it.
        if i and i % 2 == 0:
            # The corners intentionally sample three directions. The centre belongs to this axis.
            assert np.max(np.abs(np.array(frame.getpixel((512, 512))) - [(i - 1) * 12, 66, 98])) <= 3
        else:
            # The red test edit on a uniform surface hits the 36-level tone limit.
            assert np.max(np.abs(np.array(frame.getpixel((0, 0))) - [219, 36, 36])) <= 3
        offset += size
    evidence = await f.read(attempt, "documentary-10")
    assert evidence["usage"] == {"total_tokens": 43}
    assert len(evidence["context_sha256"]) == (2 if contextual else 0)
    async with f.sessions() as db:
        assert (await db.get(User, f.user.id)).render_credits == 1000 - CREDITS
        assert (await db.scalars(select(RenderAuditLog.tokens_spent))).one() == CREDITS
        assert (await db.get(Project, f.project.id)).metadata_["other_data"] == 123


@pytest.mark.asyncio
async def test_documentary_queue_without_changing_ordinary_render_routing(gallery, monkeypatch):
    f = gallery
    monkeypatch.setattr(api, "get_settings", lambda: f.settings)
    f.settings.direct_3d_jobs_enabled = False
    f.settings.documentary_360_api_queue_enabled = False
    f.settings.documentary_360_tiles_enabled = True
    f.info.update(context="wide-tiles-1", accepted_credits=CREDITS * 2)
    assert not (await f.client.get(f.url + "/render-status")).json()["enabled"]
    assert (await f.submit()).status_code == 503

    f.settings.documentary_360_api_queue_enabled = True
    f.settings.direct_3d_images_enabled = False
    assert not (await f.client.get(f.url + "/render-status")).json()["enabled"]
    assert (await f.submit()).status_code == 503
    f.settings.direct_3d_images_enabled = True
    assert (await f.client.get(f.url + "/render-status")).json()["enabled"]
    assert not (await f.client.get("/render/direct-3d-attempts/capabilities")).json()["enabled"]
    with pytest.raises(HTTPException) as exc:
        await submit_ordinary(f)
    assert exc.value.status_code == 503
    assert (await f.submit()).status_code == 202
    f.delivered.assert_awaited_once()
    assert not f.calls
    assert not f.settings.direct_3d_jobs_enabled


def test_documentary_only_api_still_needs_a_production_credit_cap():
    from app.core.config import get_settings

    settings = get_settings().model_copy(
        update=dict(
            app_env="production",
            classroom_release=False,
            direct_3d_jobs_enabled=False,
            documentary_360_api_queue_enabled=True,
            direct_3d_images_enabled=True,
            render_global_daily_token_cap=0,
        )
    )
    with pytest.raises(ValueError, match="RENDER_GLOBAL_DAILY_TOKEN_CAP"):
        settings._validate_render_queue()


@pytest.mark.asyncio
async def test_paired_tiles_need_explicit_confirmation_and_two_independent_spheres(gallery, monkeypatch):
    f = gallery
    west = {"bearing": 270, "mapped_water": False, "distance_m": 92, "area_m2": 32234, "use": "commercial"}
    lookup = AsyncMock(return_value={"west": west})
    monkeypatch.setattr(worker, "load_geography", lookup)
    f.settings.documentary_360_geography_enabled = True
    f.info.update(context="wide-tiles-1", accepted_credits=CREDITS * 2)
    assert (await f.submit()).status_code == 409
    f.settings.documentary_360_tiles_enabled = True
    f.settings.documentary_360_context_enabled = True
    status = (await f.client.get(f.url + "/render-status")).json()
    assert (status["context"], status["credits"], status["edits"]) == ("wide-tiles-1", 312, 12)
    assert status["geography"]
    assert (await f.submit(context=None, accepted_credits=CREDITS)).status_code == 409
    assert (await f.submit(accepted_credits=CREDITS)).status_code == 409
    assert not f.calls
    assert (await f.submit()).status_code == 202
    async with f.sessions() as db:
        attempt = await db.scalar(select(RenderAttempt))
    await execute(f, attempt)
    assert sorted(f.calls) == list(range(COUNT))
    assert (await f.submit()).json()["status"] == "completed"
    saved, legacy = (await f.client.get(f.url)).json()
    assert saved["context"] == "wide-tiles-1" and legacy == f.legacy
    lookup.assert_awaited_once_with(f.info["longitude"], f.info["latitude"])
    assert saved["geography"]["west"] == west
    assert worker.LICENCE in saved["attribution"]
    _, blob, offset = f.store.call_args.args
    for i, size in enumerate(saved["sizes"][1:]):
        centre = Image.open(BytesIO(blob[offset : offset + size])).getpixel((512, 512))
        assert abs(centre[0] - i * 12) <= 3
        if i % 2:  # The AI changed the map on Existing. Its source had green = 66.
            assert abs(centre[1] - 86) <= 3
        evidence = await f.read(attempt, f"documentary-{i}")
        assert len(evidence["context_sha256"]) == 1
        assert ("No water is mapped" in evidence["prompt"]) == (i in (6, 7))
        assert ("geography" in evidence) == (i in (6, 7))
        offset += size
    async with f.sessions() as db:
        assert (await db.get(User, f.user.id)).render_credits == 1000 - 312
        assert (await db.scalars(select(RenderAuditLog.tokens_spent))).one() == 312


@pytest.mark.asyncio
async def test_missing_model_stops_before_reservation_without_substitution(gallery):
    f = gallery
    f.availability.return_value = {"models": [{"id": "gpt-image-2.6-sunburst", "available": False}]}
    assert (await f.submit()).status_code == 202
    async with f.sessions() as db:
        attempt = await db.scalar(select(RenderAttempt))
    await execute(f, attempt)
    async with f.sessions() as db:
        assert (await db.get(User, f.user.id)).render_credits == 1000
        assert await db.scalar(select(RenderAuditLog)) is None
        row = await db.get(RenderAttempt, attempt.id)
        assert row.status == "failed" and "Sunburst" in row.error["message"]
    assert not f.calls


@pytest.mark.asyncio
async def test_partial_failure_refunds_once_no_raw_fallback_or_replay(gallery):
    f = gallery
    f.fail = True
    assert (await f.submit()).status_code == 202
    async with f.sessions() as db:
        attempt = await db.scalar(select(RenderAttempt))
    await execute(f, attempt)
    await execute(f, attempt)
    async with f.sessions() as db:
        await jobs.maintain_attempts(db)
        assert (await db.get(User, f.user.id)).render_credits == 1000
        reservation = await db.scalar(select(RenderAuditLog))
        assert reservation.student_refunded_at and reservation.tokens_spent == CREDITS
    assert (await f.submit()).json()["status"] == "unknown"
    assert sorted(f.calls) == [0, 2, 4]
    f.store.assert_not_called()
    assert (await f.client.get(f.url)).json() == [f.legacy]


@pytest.mark.asyncio
async def test_no_silent_upgrade_no_unconfirmed_or_unfunded_jobs(gallery, monkeypatch):
    f = gallery
    for bad in [
        dict(version=1),
        dict(version=2, accepted_credits=312),
        dict(style="isometric"),
        dict(altitude=-5),
        dict(sizes=[10] * 61),
        dict(image_url="a.jpg"),
        dict(source_fov=90),
    ]:
        assert (await f.submit(**bad)).status_code == 422
    assert (await f.submit(accepted_credits=1)).status_code == 409
    f.settings.direct_3d_images_enabled = False
    assert (await f.submit()).status_code == 503
    f.settings.direct_3d_images_enabled = True
    async with f.sessions() as db:
        (await db.get(User, f.user.id)).render_credits = CREDITS - 1
        await db.commit()
    assert (await f.submit()).status_code == 403
    monkeypatch.setattr(views, "check_project_permission", AsyncMock(side_effect=HTTPException(403)))
    assert (await f.submit()).status_code == 403
    f.delivered.assert_not_awaited()
    assert not f.calls


@pytest.mark.asyncio
async def test_limits_apply_to_the_whole_batch(gallery):
    f = gallery
    for meta in [
        {INDEX: [f.legacy] * MAX_VIEWS},
        {"render_trial_allowance": {"image_limit": 1, "user_id": str(f.user.id)}},
    ]:
        async with f.sessions() as db:
            (await db.get(Project, f.project.id)).metadata_ = meta
            await db.commit()
        assert (await f.submit()).status_code == 409
    f.delivered.assert_not_awaited()
    assert not f.calls
