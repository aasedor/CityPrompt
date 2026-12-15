"""Exercise the entire photo match path without a provider key or a live student project."""

import base64
import json
import uuid
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import select

from app.models.models import ApiUsageLog, User
from app.services import studio_interpreter as ai, studio_landmarks as landmarks
from app.services.studio_design import checked_building, studio_floor_area
from tests import test_render_attempts
from tests.test_studio_design import detailed
from tests.test_studio_interpreter import provider, public_settings, sample_sculpture

isolated = test_render_attempts.isolated


def idea(**changes):
    return {
        **sample_sculpture().model_dump(include={"volumes", "use", "entry"}),
        "portal": None,
        "width": 37,
        "depth": 25,
        "storeys": 15,
        "tower": None,
        **changes,
    }


def photo():
    raw = BytesIO()
    Image.new("RGB", (800, 1600)).save(raw, format="JPEG")
    return SimpleNamespace(read=AsyncMock(return_value=raw.getvalue()))


async def test_public_tower_research_and_floor_count(isolated, monkeypatch):
    f = isolated
    public_settings(monkeypatch, f.user)
    stub = provider({"landmark": "Calgary Tower", "confident": True})
    body = stub.json()
    body["output"].append(
        {
            "type": "web_search_call",
            "status": "completed",
            "results": [
                {"url": "https://www.calgarytower.com/architecture", "snippet": "Height of the tower 190.8 metres."},
                {"url": "http://invalid.example", "snippet": "999 metres"},
            ],
        }
    )
    ref = ai.refs.Reference("https://example.org/photo", "data:image/jpeg;base64,abc")
    monkeypatch.setattr(ai.refs, "download_views", AsyncMock(return_value=("Calgary Tower", [ref])))
    result = provider(idea(views=[dict(number=1, view="side", feature="Circular pod")], check="Pod above shaft"))
    dispatch = AsyncMock(side_effect=[httpx.Response(200, request=stub.request, json=body), result])
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        args = (db, f.user, f.project.id, uuid.uuid4(), json.dumps(detailed), "Build the Calgary Tower.", [photo()], 40)
        for invalid in (dict(estimate="height"), dict(reverse=True), dict(estimate="width", target="{}")):
            with pytest.raises(HTTPException):
                await ai.interpret(*args, sculpt=True, building_match=True, research=True, **invalid)
        dispatch.assert_not_awaited()
        answer = await ai.interpret(
            *args, sculpt=True, building_match=True, estimate="width,depth,storeys", research=True
        )
        assert answer["charged"] == 18
        assert answer["research"]["dimension_sources"] == ["https://www.calgarytower.com/architecture"]
        assert answer["research"]["views"][0]["source"] == ref.source
        row = await db.scalar(select(ApiUsageLog))
        assert row.metadata_["search_calls"] == 1 and row.metadata_["building_match"]
        assert "Build the" not in str(row.metadata_)
    lookup, generation = [c.args[0] for c in dispatch.await_args_list]
    assert "Calgary Tower" in str(lookup) and "Build the" not in str(lookup)
    assert lookup["tools"][0]["image_settings"]["max_results"] == 3
    assert generation["reasoning"]["effort"] == "medium"
    assert 1600 <= generation["max_output_tokens"] <= 3000
    content = generation["input"][0]["content"]
    assert "Height of the tower 190.8 metres" in str(content) and "999 metres" not in str(content)
    assert "storeys" not in json.loads(content[0]["text"])["site"]
    assert content[1]["detail"] == "high"
    assert Image.open(BytesIO(base64.b64decode(content[1]["image_url"].split(",")[1]))).size == (512, 1024)
    d = answer["design"]
    assert d["tower"]["height"] == 190.8 and d["storeys"] == 4 and d["width"] == 28
    measured = dict(width_m=28, depth_m=28, height_meters=190.8, source_sha256="abc")
    saved = checked_building(json.dumps(d), measured)
    assert saved["studio_design"] == d
    specs = {"imported_glb": saved, "user_generated_model": {"source_building_id": "test"}}
    assert studio_floor_area(
        dict(studio_design=d, user_generated_source_id="test"), dict(specifications=specs, floors=4)
    ) == pytest.approx(2312, abs=2)
    with pytest.raises(ValueError):
        checked_building(json.dumps(d), {**measured, "height_meters": 14.4})


def test_locked_dimensions_and_initial_portal():
    d = ai.TYPE.validate_python({**detailed, "storeys": 10, "depth": 18})
    arch = dict(wing=0, bearing=0, style="pointed arch", colour="#543210")
    result = ai.proposed_design(
        d, provider(idea(portal=arch)).json(), sculpt=True, building_match=True, estimate={"width"}
    )
    assert (result.width, result.depth, result.storeys) == (37, 18, 10)
    assert result.portal.model_dump() == arch
    assert not landmarks.calgary_request("Build the Calgary Tower but shorter")
    assert not landmarks.calgary_request("A hotel next to Calgary Tower")
    assert landmarks.calgary_request("Please build the Calgary Tower!")


def test_other_observation_towers_keep_their_own_dimensions_and_reject_impossible_profiles():
    profile = dict(height=126.5, deck=101.0, base=12.0, neck=8.0, pod=22.5, band="#996655", glass="#354a56")
    design = ai.TYPE.validate_python(detailed)

    def match(tower):
        return ai.proposed_design(
            design,
            provider(idea(tower=tower, storeys=3)).json(),
            sculpt=True,
            building_match=True,
            estimate=landmarks.DIMENSIONS,
        )

    result = match(profile)
    assert result.reference == "concept" and result.tower.height == 126.5
    assert result.tower.model_dump() == profile
    with pytest.raises(ValueError):
        match({**profile, "deck": 124.0})
    with pytest.raises(ValueError):
        match({**profile, "pod": 27.0})


async def test_expensive_search_stops_before_generation_and_releases_student_credits(isolated, monkeypatch):
    f = isolated
    public_settings(monkeypatch, f.user)
    search = provider({"landmark": "", "confident": False}, {"input_tokens": 8000, "output_tokens": 500})
    dispatch = AsyncMock(return_value=search)
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        with pytest.raises(HTTPException, match="too little"):
            await ai.interpret(
                db,
                f.user,
                f.project.id,
                uuid.uuid4(),
                json.dumps(detailed),
                "Build the Calgary Tower",
                [photo()],
                40,
                sculpt=True,
                building_match=True,
                estimate="width,depth,storeys",
                research=True,
            )
        assert dispatch.await_count == 1
        row = await db.scalar(select(ApiUsageLog))
        assert row.status == "refunded_pending"


@pytest.mark.parametrize(
    ("brief", "name", "confident", "estimate", "tokens", "use_profile"),
    [
        ("Build the Calgary Tower", "Calgary Tower, Calgary", True, "width,depth,storeys", 7850, True),
        ("Build the Calgary Tower", "Calgary Tower, Calgary", False, "width,depth,storeys", 7850, False),
        ("Build the Calgary Tower", "CN Tower, Toronto", True, "width,depth,storeys", 7850, False),
        ("Calgary Tower but shorter", "Calgary Tower", True, "width,depth,storeys", 7850, False),
        ("Build the Calgary Tower", "Calgary Tower", True, "width,depth", 7850, False),
        ("Build the Calgary Tower", "Calgary Tower", True, "width,depth,storeys", 30000, False),
    ],
)
async def test_search_budget_measured_profile(
    isolated, monkeypatch, brief, name, confident, estimate, tokens, use_profile
):
    f = isolated
    public_settings(monkeypatch, f.user)
    # Replay the cost of an actual high-context image search, including the cache write.
    stub = provider(
        {"landmark": name, "confident": confident},
        {
            "input_tokens": tokens,
            "output_tokens": 50,
            "input_tokens_details": {"cache_write_tokens": 4670},
        },
    )
    body = stub.json()
    body["output"].append({"type": "web_search_call", "status": "completed", "results": []})
    dispatch = AsyncMock(side_effect=[httpx.Response(200, request=stub.request, json=body)])
    monkeypatch.setattr(ai, "dispatch", dispatch)
    download = AsyncMock()
    monkeypatch.setattr(ai.refs, "download_views", download)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        args = (db, user, f.project.id, uuid.uuid4(), json.dumps(detailed), brief, [photo()], 40)
        options = dict(sculpt=True, building_match=True, research=True, estimate=estimate)
        if use_profile:
            answer = await ai.interpret(*args, **options)
            assert answer["charged"] == 17 and user.render_credits == 983
            assert answer["design"]["tower"]["height"] == 190.8
            assert answer["design"]["reference"] == "calgary-tower"
            assert answer["research"]["views"] == [] and answer["research"]["checked"] == 0
            assert "published" in answer["research"]["check"]
            row = await db.scalar(select(ApiUsageLog))
            assert row.status == "charged" and row.credits_used == 17
            assert row.metadata_["provider_cost_tenths_micro_usd"] == 841400
            with pytest.raises(HTTPException) as duplicate:
                await ai.interpret(*args, **options)
            assert duplicate.value.status_code == 409
        else:
            with pytest.raises(HTTPException, match="too little"):
                await ai.interpret(*args, **options)
            assert user.render_credits == 1000
        assert dispatch.await_count == 1
        download.assert_not_awaited()


async def test_photo_only_when_search_unsupported(isolated, monkeypatch):
    f = isolated
    public_settings(monkeypatch, f.user)
    dispatch = AsyncMock(side_effect=[httpx.Response(403), provider(idea())])
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        answer = await ai.interpret(
            db,
            f.user,
            f.project.id,
            uuid.uuid4(),
            json.dumps(detailed),
            "",
            [photo()],
            40,
            sculpt=True,
            building_match=True,
            estimate="width,depth,storeys",
            research=True,
        )
        assert "unavailable" in answer["research"]["check"]
        assert answer["charged"] == 8 and answer["design"]["width"] == 37
        assert dispatch.await_count == 2
