import asyncio
import json
import uuid
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from app.api.v1.architecture import authorize, history, sanitize
from app.architecture import jobs, pipeline
from app.architecture.pipeline import Brief, BudgetExceeded, Cancelled, Review, generate
from app.architecture.provider import Astra, schema_for
from app.architecture.spec import Design, Overrides, constrain
from app.models.models import ApiUsageLog, User
from fastapi import HTTPException, Response
from PIL import Image
from pydantic import ValidationError
from tests import test_render_attempts

isolated = test_render_attempts.isolated

FIXTURES = Path(pipeline.__file__).parent / "fixtures"
STONE = Design.model_validate_json((FIXTURES / "brownstone.json").read_bytes())
BRIEF = Brief(mode="photograph", description="", quality="standard", locks=Overrides(width=6.096))


@pytest.mark.parametrize("source", sorted(FIXTURES.glob("*.json")), ids=lambda p: p.stem)
def test_geometry_inputs(source):
    spec = Design.model_validate_json(source.read_bytes())
    design = spec.compile("standard")
    assert sum(design["levels"]) == pytest.approx(spec.dimensions.height)
    assert design["grid_x_m"][-1] == pytest.approx(spec.dimensions.width)
    assert min(design["window_heights_m"]) > 0
    assert len(design["levels"]) == spec.dimensions.storeys


def test_locks_recompute_grid_and_typical_floors():
    assert STONE.levels() == pytest.approx([2.1, 3.9, 3.39, 3.11])
    assert constrain(STONE, Overrides(height=12.5, depth=13.716)) == STONE
    wider = constrain(STONE, Overrides(width=12.192, storeys=6, wall="concrete"))
    assert wider.bays == 6 and wider.window_width == 1.1 and wider.wall == "concrete"
    assert wider.dimensions.height == 19
    assert wider.dimensions.chimney_top == pytest.approx(20.4)
    assert wider.levels()[1] == pytest.approx(3.9)
    with pytest.raises(ValidationError):
        constrain(STONE, Overrides(height=4, storeys=6, floor=3.2))
    with pytest.raises(ValidationError):
        Design.model_validate({**STONE.model_dump(), "script": "untrusted"})


def test_access_and_safe_ingest():
    uid, project = uuid.uuid4(), uuid.uuid4()
    row = SimpleNamespace(
        user_id=uid,
        operation="public_design",
        metadata_={"architecture": {"project": str(project)}},
    )
    assert authorize(row, SimpleNamespace(id=uid), project) is row
    for u, p in [(uuid.uuid4(), project), (uid, uuid.uuid4())]:
        with pytest.raises(HTTPException):
            authorize(row, SimpleNamespace(id=u), p)
    for blob in (b"<svg/>", b"%PDF-1.7 /Launch %%EOF", b"%PDF-incomplete"):
        with pytest.raises(ValueError):
            sanitize(blob, "drawings")
    with pytest.raises(ValueError):
        sanitize(b"%PDF-1.7 %%EOF", "photograph")
    f = BytesIO()
    Image.new("RGB", (80, 90)).save(f, "PNG")
    mime, data = sanitize(f.getvalue(), "photograph")
    assert mime == "image/jpeg" and Image.open(BytesIO(data)).size == (80, 90)


def test_provider_schema_all_required():
    root = schema_for(Review)
    for obj in [root, *root["$defs"].values()]:
        assert not obj["additionalProperties"]
        assert set(obj["properties"]) == set(obj["required"])


@pytest.mark.asyncio
async def test_no_request_above_ceiling(monkeypatch):
    monkeypatch.delenv("ASTRA_BUILDING_MODEL", raising=False)

    def mock(req):
        assert req.url.path.endswith("input_tokens")
        return httpx.Response(200, json={"input_tokens": 250000})

    async with httpx.AsyncClient(base_url="https://example.invalid/v1/", transport=httpx.MockTransport(mock)) as client:
        runner = Astra(client, [], 10, AsyncMock())
        with pytest.raises(BudgetExceeded):
            await runner.design(BRIEF)
        assert not runner.pending and not runner.usage


@pytest.mark.asyncio
async def test_responses_payload_and_usage(monkeypatch):
    monkeypatch.delenv("ASTRA_BUILDING_MODEL", raising=False)

    def mock(req):
        body = json.loads(req.content)
        if req.url.path.endswith("input_tokens"):
            return httpx.Response(200, json={"input_tokens": 1500})
        assert body["store"] is False and body["text"]["format"]["strict"]
        assert body["input"][0]["content"][1]["type"] == "input_image"
        assert body["model"] == "gpt-6.3-astra" and "tools" not in body
        return httpx.Response(
            200,
            json={
                "id": "mock",
                "usage": {
                    "input_tokens": 1500,
                    "output_tokens": 1000,
                    "output_tokens_details": {"reasoning_tokens": 100},
                },
                "status": "completed",
                "output": [
                    {
                        "type": "message",
                        "content": [{"type": "output_text", "text": STONE.model_dump_json()}],
                    }
                ],
            },
        )

    async with httpx.AsyncClient(base_url="https://example.invalid/v1/", transport=httpx.MockTransport(mock)) as client:
        runner = Astra(client, [("image/jpeg", b"placeholder")], 380, AsyncMock())
        assert await runner.design(BRIEF) == STONE
        assert runner.spent == 520000 and not runner.pending


@pytest.mark.asyncio
@pytest.mark.parametrize("uncertain", [False, True])
async def test_review_keeps_best_candidate(tmp_path, monkeypatch, uncertain):
    revised = constrain(STONE, Overrides(width=6.15, wall="red brick"))
    scores = [
        Review(score=89, acceptable=True, rationale="keep", issues=[], revision=revised),
        Review(score=67, acceptable=True, rationale="regression", issues=[], revision=None),
    ]
    ai = SimpleNamespace(
        usage=[],
        design=AsyncMock(return_value=STONE),
        review=AsyncMock(side_effect=scores),
    )

    async def build(recipe, folder, notify):
        assert recipe["dimensions"]["width"] == 6.096
        folder.mkdir()

    monkeypatch.setattr(
        pipeline,
        "validate_output",
        lambda *_: dict(
            hash="fixture",
            build_seconds=1,
            render_seconds=2,
            target={},
            bounds_m=[6.115, 18.08, 13.9],
        ),
    )
    monkeypatch.setenv("ASTRA_MAX_CORRECTIONS", "3")
    if uncertain:

        async def review(*args):
            if len(scores) == 2:
                return scores.pop(0)
            ai.pending = True
            raise ValueError("Missing usage")

        ai.review = review
        with pytest.raises(ValueError, match="Missing usage"):
            await generate(BRIEF, ai, tmp_path, AsyncMock(), build)
        return
    folder, design, _, record = await generate(BRIEF, ai, tmp_path, AsyncMock(), build)
    assert design == STONE and folder.name == "pass-0" and len(record["attempts"]) == 2


@pytest.mark.asyncio
async def test_cancellation_prevents_provider_call(tmp_path):
    ai = SimpleNamespace(design=AsyncMock())
    with pytest.raises(Cancelled):
        await generate(BRIEF, ai, tmp_path, AsyncMock(side_effect=Cancelled()))
    ai.design.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "pending,stage,expected,charge",
    [
        (False, "ready", "charged", 2),
        (False, "failed", "charged", 0),
        (True, "failed", "uncertain", 0),
    ],
)
async def test_settle_once(monkeypatch, pending, stage, expected, charge):
    finish = AsyncMock()
    monkeypatch.setattr(jobs.budget, "finish_design", finish)
    row = SimpleNamespace(status="held", metadata_={"maximum": 100, "architecture": {}})
    for _ in range(2):
        await jobs.settle(
            None,
            row,
            stage,
            [dict(units=99000, usage=dict(input_tokens=50, output_tokens=10))],
            pending,
        )
    assert row.status == expected and row.metadata_["studio_student_credits"] == charge
    assert row.credits_used == (100 if pending else 2)
    finish.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize("status,expected", [("ready", 98), ("failed", 100), ("cancelled", 100)])
async def test_architecture_refund_preserves_provider_spend(status, expected):
    from datetime import datetime, timezone

    account = SimpleNamespace(render_credits=0, credits_reset_at=None)
    db = SimpleNamespace(get=AsyncMock(return_value=account), commit=AsyncMock())
    row = SimpleNamespace(
        user_id=uuid.uuid4(),
        operation=jobs.budget.PUBLIC_DESIGN,
        status="held",
        created_at=datetime.now(timezone.utc),
        metadata_={"maximum": 100, "architecture": {}},
    )
    for _ in range(2):
        await jobs.settle(db, row, status, [dict(units=99000, usage=dict(input_tokens=50, output_tokens=10))])
    assert row.credits_used == 2 and account.render_credits == expected
    db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_missing_architecture_worker_does_not_reserve_or_upload(monkeypatch):
    from app.api.v1.architecture import submit

    db = SimpleNamespace(get=AsyncMock(return_value=None))
    reserve, upload = AsyncMock(), AsyncMock()
    monkeypatch.setattr(jobs.budget, "reserve_public", reserve)
    monkeypatch.setattr(jobs, "put", upload)
    monkeypatch.setattr(jobs.budget, "architecture_limit", lambda: 1000)
    monkeypatch.setattr(jobs, "limits", lambda: {"standard": 380})
    monkeypatch.setattr(jobs, "worker_ready", lambda *_: False)
    description = BRIEF.model_copy(update={"mode": "description", "description": "townhouse"})
    with pytest.raises(HTTPException) as error:
        await submit(
            uuid.uuid4(), uuid.uuid4(), 380, description.model_dump_json(), [], SimpleNamespace(id=uuid.uuid4()), db
        )
    assert error.value.status_code == 503
    reserve.assert_not_called()
    upload.assert_not_called()


def test_worker_preflight_requires_the_matching_queue_image_and_quote(monkeypatch):
    monkeypatch.delenv("ASTRA_WORKER_BLENDER", raising=False)
    send = Mock()
    monkeypatch.setattr(jobs.celery_app, "send_task", send)
    send.return_value.get.return_value = {"standard": 380}
    assert jobs.worker_ready("standard", 380)
    assert send.call_args.kwargs["queue"] == jobs.QUEUE
    assert send.call_args.kwargs["retry"] is False
    assert not jobs.worker_ready("standard", 780)
    send.return_value.get.side_effect = TimeoutError
    assert not jobs.worker_ready("standard", 380)
    monkeypatch.setattr(jobs, "limits", lambda: {"standard": 380})
    inspect = Mock(side_effect=FileNotFoundError)
    monkeypatch.setattr(jobs.subprocess, "run", inspect)
    assert jobs.probe() == {}
    inspect.side_effect = None
    assert jobs.probe() == {"standard": 380}
    assert inspect.call_args.args[0][:3] == ["docker", "image", "inspect"]


@pytest.mark.asyncio
@pytest.mark.parametrize("role,allowed", [("viewer", False), ("editor", False), ("admin", True), ("cofounder", True)])
async def test_owner_is_required_even_for_admins(role, allowed):
    from app.api.v1.architecture import owner

    user = SimpleNamespace(role=role, is_active=True, id=uuid.uuid4())
    project = uuid.uuid4()
    db = SimpleNamespace(scalar=AsyncMock(return_value=project))
    if allowed:
        assert await owner(project, user, db) is user
        db.scalar.return_value = None
        with pytest.raises(HTTPException) as denied:
            await owner(project, user, db)
        assert denied.value.status_code == 404
    else:
        with pytest.raises(HTTPException) as denied:
            await owner(project, user, db)
        assert denied.value.status_code == 403
        db.scalar.assert_not_awaited()


def test_no_pdf_or_credentials_in_worker(monkeypatch):
    from app.architecture import host

    monkeypatch.setenv("OPENAI_API_KEY", "canary")
    monkeypatch.setenv("DATABASE_URL", "canary")
    assert "canary" not in str(host.environment("job"))
    with pytest.raises(ValueError):
        sanitize(b"%PDF-1.7 %%EOF", "drawings")


def test_host_probe_requires_an_isolated_healthy_worker(monkeypatch):
    from app.architecture import host

    monkeypatch.setenv("ASTRA_WORKER_BLENDER", "1")
    monkeypatch.setattr(jobs, "limits", lambda: {"standard": 380})
    check = Mock(side_effect=RuntimeError("unavailable"))
    monkeypatch.setattr(host, "check", check)
    assert jobs.probe() == {}
    check.side_effect = None
    assert jobs.probe() == {"standard": 380}


@pytest.mark.asyncio
async def test_concurrent_admin_request_rolls_back_without_dispatch(monkeypatch):
    from app.api.v1.architecture import submit

    db = SimpleNamespace(
        get=AsyncMock(return_value=None), scalar=AsyncMock(return_value=uuid.uuid4()), rollback=AsyncMock()
    )
    monkeypatch.setattr(jobs.budget, "architecture_limit", lambda: 1700)
    monkeypatch.setattr(jobs.budget, "reserve_public", AsyncMock())
    monkeypatch.setattr(jobs, "limits", lambda: {"standard": 380})
    monkeypatch.setattr(jobs, "worker_ready", lambda *_: True)
    send = Mock()
    monkeypatch.setattr(jobs.celery_app, "send_task", send)
    description = BRIEF.model_copy(update={"mode": "description", "description": "townhouse"})
    with pytest.raises(HTTPException) as error:
        await submit(
            uuid.uuid4(), uuid.uuid4(), 380, description.model_dump_json(), [], SimpleNamespace(id=uuid.uuid4()), db
        )
    assert error.value.status_code == 409
    db.rollback.assert_awaited_once()
    send.assert_not_called()


def configure_pilot(monkeypatch, limit=1000):
    config = SimpleNamespace(
        classroom_release=False,
        studio_public_monthly_credits=40,
        astra_building_monthly_credits=limit,
        openai_api_key="local-fixture",
    )
    monkeypatch.setattr(jobs.budget, "get_settings", lambda: config)
    monkeypatch.setattr(jobs, "get_settings", lambda: config)
    monkeypatch.setenv("ASTRA_BUILDING_ENABLED", "1")
    monkeypatch.setenv("ASTRA_BUILDING_CREDIT_CAP", "380")
    monkeypatch.delenv("ASTRA_WORKER_BLENDER", raising=False)
    return config


def test_monthly_generator_opt_in_is_independent_and_excludes_classrooms(monkeypatch):
    config = configure_pilot(monkeypatch, 0)
    assert jobs.limits() == {}
    config.studio_public_monthly_credits = 0
    config.astra_building_monthly_credits = 1000
    assert jobs.limits() == {"quick": 120, "standard": 380}
    config.classroom_release = True
    assert jobs.limits() == {} and not jobs.budget.architecture_limit()


@pytest.mark.parametrize("studio_status", ["charged", "overrun"])
async def test_admin_building_reservation_survives_exhausted_park_pool(isolated, monkeypatch, studio_status):
    from app.api.v1.architecture import submit

    f = isolated
    configure_pilot(monkeypatch)
    send = Mock()
    monkeypatch.setattr(jobs, "worker_ready", lambda *_: True)
    monkeypatch.setattr(jobs.celery_app, "send_task", send)
    monkeypatch.setattr(jobs, "put", Mock())
    brief = BRIEF.model_copy(update={"mode": "description", "description": "townhouse"})
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        user.role = "admin"
        user.render_credits = 1000
        db.add(
            ApiUsageLog(
                user_id=user.id,
                provider="openai",
                operation=jobs.budget.PUBLIC_DESIGN,
                credits_used=40,
                status=studio_status,
                metadata_={"kind": "park"},
            )
        )
        await db.commit()
        assert (await jobs.budget.public_budget(db, user))["class_available"] == 0
        quote = await history(f.project.id, Response(), user, db)
        assert quote["budget"]["remaining"] == 1000 and quote["modes"]["standard"] == 380
        request_id = uuid.uuid4()
        args = f.project.id, request_id, 380, brief.model_dump_json(), [], user, db
        job = await submit(*args)
        assert job["stage"] == "queued" and (await submit(*args))["id"] == job["id"]
        send.assert_called_once()
        assert user.render_credits == 620
        quote = await history(f.project.id, Response(), user, db)
        assert quote["budget"]["remaining"] == 620 and quote["budget"]["pending"] == 380
        assert (await jobs.budget.public_budget(db, user))["pending"] == 380
        row = await jobs.locked(db, job["id"])
        await jobs.settle(db, row, "failed", [{"units": 150000, "usage": {"input_tokens": 100, "output_tokens": 10}}])
        quote = await history(f.project.id, Response(), user, db)
        assert user.render_credits == 1000 and quote["budget"]["remaining"] == 997
        assert quote["budget"]["pending"] == 0
        assert (await jobs.budget.public_budget(db, user))["class_available"] == 0
        reset = await jobs.budget.public_budget(db, user, quote["budget"]["resets"], architecture=True)
        assert reset["class_available"] == 1000


async def test_admin_pool_serializes_competing_accounts_and_isolates_overruns(isolated, monkeypatch):
    f = isolated
    configure_pilot(monkeypatch, 380)
    metadata = {"architecture": {"project": str(f.project.id)}}
    async with f.sessions() as db:
        users = [
            User(id=uuid.uuid4(), email=f"{uuid.uuid4()}@test.invalid", role=role, full_name="QA", render_credits=600)
            for role in ("admin", "cofounder")
        ]
        db.add_all(users)
        await db.commit()

    async def reserve(user):
        async with f.sessions() as db:
            try:
                row = await jobs.budget.reserve_public(db, user, 380, uuid.uuid4(), metadata)
                await db.commit()
                return row.id
            except HTTPException as exc:
                assert exc.status_code == 403 and "monthly" in exc.detail
                return None

    ids = await asyncio.gather(*(reserve(user) for user in users))
    assert ids.count(None) == 1
    async with f.sessions() as db:
        row = await jobs.locked(db, next(key for key in ids if key))
        row.status = "overrun"
        row.credits_used = 1
        await db.commit()
        assert (await jobs.budget.public_budget(db, users[0]))["class_available"] == 40
        state = await jobs.budget.public_budget(db, users[0], architecture=True)
        assert state["overrun"] and state["class_available"] == 0


async def test_admin_pool_requires_role_and_personal_credits(isolated, monkeypatch):
    configure_pilot(monkeypatch)
    async with isolated.sessions() as db:
        user = await db.get(User, isolated.user.id)
        metadata = {"architecture": {"project": str(isolated.project.id)}}
        for role, balance in (("editor", 900), ("admin", 379)):
            user.role = role
            user.render_credits = balance
            await db.commit()
            with pytest.raises(HTTPException) as error:
                await jobs.budget.reserve_public(db, user, 380, uuid.uuid4(), metadata)
            assert error.value.status_code == 403 and user.render_credits == balance
