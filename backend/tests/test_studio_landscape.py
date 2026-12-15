from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock
import json
import math
import uuid

import httpx
import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import select

from app.api.v1 import model_library
from app.models.models import ApiUsageLog, User
from app.services import studio_interpreter as ai
from app.services.studio_design import validate_studio_zone
from tests import test_render_attempts
from tests.test_studio_design import park
from tests.test_studio_interpreter import options, provider, public_settings

isolated = test_render_attempts.isolated

planting = dict(
    outline=[100, 65, 85, 78, 94, 95, 80, 76], hedge="scroll", hedgeHeight=45, treeForm="boxed", palette="formal"
)
idea = dict(options(park), landscape=planting, centre="pool", path="curved", trees=24)


def test_tree_lined_walks_correct_an_empty_provider_count_and_respect_exclusions():
    original = ai.TYPE.validate_python(park)
    output = provider(dict(idea, trees=0)).json()
    for brief, expected in (("Create tree-lined walks", 16), ("No tree-lined walks", 0), ("A formal garden", 0)):
        assert ai.proposed_design(original, output, landscape=True, brief=brief).trees == expected


def test_park_text_references_are_not_reported_as_photos():
    request = ai.request_body(ai.TYPE.validate_python(park), "garden", [], landscape=True)
    source = "https://example.org/garden"
    lookup = {
        "output": [
            {
                "type": "web_search_call",
                "status": "completed",
                "results": [
                    {"url": source, "snippet": "Reflecting pool and trees."},
                    {"url": "file:///private", "snippet": "private trees"},
                    {"url": "https://example.org/other", "snippet": "Nearby accommodation."},
                ],
            }
        ]
    }
    assert ai.refs.add_garden_context(request, lookup, "A garden") == [source]
    assert "Reflecting pool and trees." in json.dumps(request)
    assert "private trees" not in json.dumps(request)


def test_park_recipe_and_shared_zone_validation():
    original = ai.TYPE.validate_python(park)
    payload = ai.request_body(original, "A reflecting pool", [], landscape=True)
    schema = payload["text"]["format"]["schema"]
    assert set(schema["required"]) == set(idea)
    assert schema["additionalProperties"] is False and "outline" in schema["$defs"]["Landscape"]["required"]
    result = ai.proposed_design(original, provider(idea).json(), landscape=True)
    assert result.model_dump() == {**park, **idea}
    assert ai.TYPE.validate_json(result.model_dump_json()) == result
    individual = {**planting, "outline": planting["outline"] * 4}
    unique = ai.proposed_design(original, provider(dict(idea, landscape=individual)).json(), landscape=True)
    assert unique.landscape.outline == individual["outline"]
    ring = [[x / 111320, y / 111320] for x, y in [(0, 0), (0, 42), (-36, 42), (-36, 0)]]
    validate_studio_zone("green_space", {"studio_design": result.model_dump()}, ring)
    for bad in [
        dict(hedgeHeight=400),
        dict(hedge="custom"),
        dict(outline=[100] * 7),
        dict(outline=[100] * 16),
        dict(outline=[25] * 7 + [101]),
        dict(outline=[25] * 7 + [False]),
        dict(url="https://example.org"),
    ]:
        with pytest.raises(ValueError):
            ai.proposed_design(original, provider(dict(idea, landscape={**planting, **bad})).json(), landscape=True)
    with pytest.raises(ValueError):
        ai.proposed_design(original, provider(dict(idea, width=72)).json(), landscape=True)
    with pytest.raises(ValueError):
        ai.TYPE.validate_python(dict(park, centre="pond"))


def photo():
    raw = BytesIO()
    Image.new("RGB", (40, 40), "green").save(raw, format="PNG")
    return SimpleNamespace(read=AsyncMock(return_value=raw.getvalue()))


@pytest.mark.parametrize("match", [True, False])
async def test_park_research_with_public_credits(isolated, monkeypatch, match):
    f = isolated
    cfg = public_settings(monkeypatch, f.user)
    monkeypatch.setattr(model_library, "get_settings", lambda: cfg)
    monkeypatch.setattr(model_library, "check_project_permission", AsyncMock())
    discovery = provider({"landmark": "Public Garden", "confident": match})
    data = discovery.json()
    url = "https://images.openai.com/static-rsc-3/01234567890123456"
    result = {"type": "image_result", "source_website_url": "https://example.org/garden", "thumbnail_url": url}
    rows = [
        result,
        result,
        {**result, "thumbnail_url": url + "copy"},
        {**result, "thumbnail_url": "https://example.org/download"},
    ]
    data["output"].append({"type": "web_search_call", "status": "completed", "results": rows})
    lookup = httpx.Response(200, request=discovery.request, json=data)
    original = await photo().read()
    water = BytesIO()
    Image.new("RGB", (56, 40), "blue").save(water, format="PNG")
    fetched = []

    def serve(request):
        fetched.append(str(request.url))
        content = original if str(request.url).endswith("copy") else water.getvalue()
        return httpx.Response(200, headers={"content-type": "image/png"}, content=content)

    client = httpx.AsyncClient
    monkeypatch.setattr(ai.refs.httpx, "AsyncClient", lambda **kw: client(transport=httpx.MockTransport(serve), **kw))
    output = idea
    if match:
        note = dict(number=1, view="water", feature="Low curved coping")
        output = dict(idea, views=[note, {**note, "number": 2, "view": "plan"}], check="Round pool, smaller footprint")
    send = AsyncMock(side_effect=[lookup, provider(output)])
    monkeypatch.setattr(ai, "dispatch", send)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        quote = await model_library.studio_quote(f.project.id, user, db)
        assert quote["park_research_available"] and quote["park_landscape"] and not quote["research_available"]
        args = (db, user, f.project.id, uuid.uuid4(), json.dumps(park), "private custom brief", [photo()], 40)
        with pytest.raises(HTTPException):
            await ai.interpret(*args, landscape=True, research=True, reverse=True)
        send.assert_not_awaited()
        for invalid in ("[]", "[[0,0],[1,1],[2,2]]", "[[0,0],[40,0],[40,40]]", '[["bad"]]'):
            with pytest.raises(HTTPException, match="outline"):
                await ai.interpret(*args, landscape=True, research=True, park_outline=invalid)
        send.assert_not_awaited()
        outline = "[[-30,-20],[30,-20],[30,20],[-30,20]]"
        context = {"paths": [[[-40, 0], [-30, 0]]], "blocks": [], "gates": [[-30, 0]]}
        for extra in ({"name": "secret"}, {"paths": [[[9999, 0], [0, 0]]]}, {"blocks": [[[0, 0]]]}):
            with pytest.raises(HTTPException, match="surroundings"):
                await ai.interpret(
                    *args, landscape=True, park_outline=outline, park_context=json.dumps({**context, **extra})
                )
        send.assert_not_awaited()
        response = await ai.interpret(
            *args, landscape=True, research=True, park_outline=outline, park_context=json.dumps(context)
        )
        assert send.await_count == 2
        assert sorted(fetched) == ([url, url + "copy"] if match else [])
        search = send.await_args_list[0].args[0]
        assert search["max_tool_calls"] == 1 and "park" in search["instructions"]
        assert "private custom brief" not in json.dumps(search) and str(f.project.id) not in json.dumps(search)
        request = send.await_args_list[1].args[0]
        assert "Local perimeter" in request["instructions"] and "Local perimeter" not in json.dumps(search)
        images = [p for p in request["input"][0]["content"] if p["type"] == "input_image"]
        assert len(images) == 2 + int(match)
        assert images[1]["image_url"].startswith("data:image/png;base64,")
        assert images[1]["image_url"] not in json.dumps(search)
        assert "site diagram" in request["instructions"]
        assert response["design"] == {**park, **idea}
        assert response["charged"] == 18 and user.render_credits == 982
        assert response["research"]["checked"] == int(match)
        assert response["research"]["views"] == (
            [dict(view="water", feature="Low curved coping", source="https://example.org/garden")] if match else []
        )
        row = (await db.scalars(select(ApiUsageLog))).one()
        assert row.status == "charged" and "base64" not in json.dumps(row.metadata_)
        with pytest.raises(HTTPException) as exc:
            await ai.interpret(*args, landscape=True, research=True)
        assert exc.value.status_code == 409
        assert send.await_count == 2


async def test_declined_search_still_generates_from_original(isolated, monkeypatch):
    f = isolated
    public_settings(monkeypatch, f.user)
    denial = httpx.Response(403, request=provider({}).request)
    send = AsyncMock(side_effect=[denial, provider(idea)])
    monkeypatch.setattr(ai, "dispatch", send)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        response = await ai.interpret(
            db,
            user,
            f.project.id,
            uuid.uuid4(),
            json.dumps(park),
            "garden",
            [photo()],
            40,
            landscape=True,
            research=True,
        )
        assert send.await_count == 2 and response["design"] == {**park, **idea}
        assert response["charged"] == math.ceil(ai.usage_charge(provider(idea).json()["usage"])[0] / 50_000)
        assert "unavailable" in response["research"]["check"] and not response["research"]["views"]
        assert 1000 - user.render_credits == response["charged"]


@pytest.mark.parametrize("tokens", [16000, 26000])
async def test_park_lookup_cannot_exhaust_the_user_reservation(isolated, monkeypatch, tokens):
    f = isolated
    public_settings(monkeypatch, f.user)
    send = AsyncMock(return_value=provider({}, {"input_tokens": tokens, "output_tokens": 1}))
    monkeypatch.setattr(ai, "dispatch", send)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        with pytest.raises(HTTPException) as exc:
            await ai.interpret(
                db,
                user,
                f.project.id,
                uuid.uuid4(),
                json.dumps(park),
                "garden",
                [photo()],
                40,
                landscape=True,
                research=True,
            )
        assert exc.value.status_code == 502
        send.assert_awaited_once()
        assert user.render_credits == 1000


@pytest.mark.parametrize(
    "brief, centre",
    [
        (
            "A park like Central Memorial Park in Calgary with a goat statue in the middle",
            "goat statue",
        ),
        ("A small pocket garden with a statue of a mountain goat", "goat statue"),
        ("A neighbourhood square with a bronze deer sculpture", "stag statue"),
        ("An abstract sculpture on the main axis", "abstract sculpture"),
        ("An obelisk at the centre", "obelisk"),
        ("Like Versailles, no goat statue", "pool"),
        ("A park near Goat Creek", "pool"),
    ],
)
def test_centrepiece_survives_conflicting_reference_and_reopening(brief, centre):
    draft = ai.proposed_design(
        ai.TYPE.validate_python(park),
        provider(idea).json(),
        landscape=True,
        brief=brief,
    )
    assert draft.centre == centre
    assert draft.landscape.hedge == "scroll"
    assert ai.TYPE.validate_json(draft.model_dump_json()) == draft
