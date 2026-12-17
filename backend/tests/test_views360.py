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
from app.schemas.documentary360 import Capture, DocumentaryRequest, COUNT, CREDITS, INDEX, MAX_VIEWS
from app.services import documentary360 as worker, documentary_stitch as stitch, render_attempts as jobs
from tests.test_render_attempts import isolated as queue_fixture, execute  # noqa: F401


def image(edge, colour, fmt="JPEG"):
    stream = BytesIO()
    Image.new("RGB", (edge, edge), colour).save(stream, fmt)
    return stream.getvalue()


@pytest.fixture
def package():
    frames = [image(1536, (i * 12, 66, 98)) for i in range(COUNT)]
    return dict(
        version=2,
        longitude=-114,
        latitude=51,
        elevation=1032,
        altitude=120,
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
        project_id=uuid4(), capture=Capture.model_validate(info), sources=base64.b64encode(data).decode()
    )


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
    f.info, f.raw = package
    f.legacy = {"id": str(uuid4()), "style": "isometric", "version": 1, "sizes": [100] * 61}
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
        assert list(files) == ["image[]"]
        assert "isometric" not in data["prompt"].lower()
        index = round(Image.open(BytesIO(files["image[]"][1])).getpixel((1, 1))[0] / 12)
        assert data["prompt"] == worker.instruction(index)
        f.calls.append(index)
        if f.fail and index == 1:
            return httpx.Response(429)
        return httpx.Response(200, json={"data": [{"b64_json": originals[index % 2]}], "usage": {"total_tokens": 43}})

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
async def test_confirmed_render_is_paid_once_and_reopens_alongside_legacy(gallery):
    f = gallery
    status = (await f.client.get(f.url + "/render-status")).json()
    from app.api.v1.render import _MODEL_TOKEN_COST

    assert CREDITS == COUNT * _MODEL_TOKEN_COST["gpt-image-2.6-sunburst"]
    assert status == {"enabled": True, "credits": 312, "edits": 12, "latest": None}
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
    assert sorted(f.calls) == list(range(COUNT))
    assert (await f.submit()).json() == status
    assert (await f.client.get(f"/render/direct-3d-attempts?project_id={f.project.id}")).json() == []
    assert (await f.client.get(f"/render/direct-3d-attempts/{attempt.id}/result")).status_code == 409
    saved, legacy = (await f.client.get(f.url)).json()
    assert legacy == f.legacy
    assert saved["id"] == status["id"] and saved["style"] == "documentary" and saved["version"] == 2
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
        assert frame.getpixel((0, 0))[2 if i and i % 2 == 0 else 0] >= 250
        offset += size
    assert (await f.read(attempt, "documentary-11"))["usage"] == {"total_tokens": 43}
    async with f.sessions() as db:
        assert (await db.get(User, f.user.id)).render_credits == 1000 - CREDITS
        assert (await db.scalars(select(RenderAuditLog.tokens_spent))).one() == CREDITS
        assert (await db.get(Project, f.project.id)).metadata_["other_data"] == 123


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
    assert sorted(f.calls) == [0, 1, 2]
    f.store.assert_not_called()
    assert (await f.client.get(f.url)).json() == [f.legacy]


@pytest.mark.asyncio
async def test_no_silent_upgrade_no_unconfirmed_or_unfunded_jobs(gallery, monkeypatch):
    f = gallery
    for bad in [
        dict(version=1),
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
