import json
import uuid
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from app.api.v1.architecture import authorize, sanitize
from app.architecture import jobs, pipeline
from app.architecture.pipeline import Brief, BudgetExceeded, Cancelled, Review, generate
from app.architecture.provider import Astra, schema_for
from app.architecture.spec import Design, Overrides, constrain
from fastapi import HTTPException
from PIL import Image
from pydantic import ValidationError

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
    monkeypatch.setattr(jobs.budget, "public_limit", lambda: 1000)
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
    from unittest.mock import Mock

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
    from unittest.mock import Mock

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
    from unittest.mock import Mock

    from app.api.v1.architecture import submit

    db = SimpleNamespace(
        get=AsyncMock(return_value=None), scalar=AsyncMock(return_value=uuid.uuid4()), rollback=AsyncMock()
    )
    monkeypatch.setattr(jobs.budget, "public_limit", lambda: 1700)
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
