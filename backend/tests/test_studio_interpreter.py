import asyncio
import base64
import json
import uuid
from datetime import datetime, timezone
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import select

from app.api.v1 import direct_3d_render as direct
from app.models.models import ApiUsageLog, User
from app.services import studio_budget as ledger, studio_interpreter as ai
from tests import test_render_attempts
from tests.test_studio_design import building, detailed, park


isolated = test_render_attempts.isolated


def provider(idea, usage=None):
    return httpx.Response(
        200,
        request=httpx.Request("POST", "https://example.invalid"),
        json={
            "status": "completed",
            "id": "test",
            "usage": usage or {"input_tokens": 2500, "output_tokens": 500},
            "output": [
                {
                    "type": "message",
                    "content": [{"type": "output_text", "text": json.dumps(idea)}],
                }
            ],
        },
    )


def settings(monkeypatch, user):
    config = SimpleNamespace(
        studio_pilot_users={user.id},
        studio_funded_credits=40000,
        studio_funded_month=datetime.now(timezone.utc).strftime("%Y-%m"),
        studio_astra_enabled=True,
        studio_astra_model="gpt-6.3-astra",
        openai_api_key="never-sent",
        classroom_release=True,
    )
    monkeypatch.setattr(ai, "get_settings", lambda: config)
    monkeypatch.setattr(ledger, "get_settings", lambda: config)
    return config


def options(plan):
    return {k: v for k, v in plan.items() if k not in ai.LOCKED}


def public_settings(monkeypatch, user, cap=80):
    config = settings(monkeypatch, user)
    config.classroom_release = False
    config.studio_astra_enabled = False
    config.studio_pilot_users.clear()
    config.studio_public_monthly_credits = cap
    return config


async def test_public_quote_and_actual_charge_share_render_balance(isolated, monkeypatch):
    from app.api.v1 import model_library

    f = isolated
    config = public_settings(monkeypatch, f.user, 0)
    monkeypatch.setattr(model_library, "get_settings", lambda: config)
    monkeypatch.setattr(model_library, "check_project_permission", AsyncMock())
    dispatch = AsyncMock(return_value=provider({**options(park), "trees": 20}))
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        assert await model_library.studio_quote(f.project.id, user, db) == {"enabled": False}
        config.studio_public_monthly_credits = 40
        quote = await model_library.studio_quote(f.project.id, user, db)
        assert quote["enabled"] and quote["funded"] and quote["public_credits"]
        assert quote["sculpt_available"] and quote["park_generation"] and not quote["research_available"]
        args = (db, user, f.project.id, uuid.uuid4(), json.dumps(park), "more trees", [], 40)
        answer = await ai.interpret(*args)
        assert answer["charged"] == 8 and user.render_credits == 992
        quote = await model_library.studio_quote(f.project.id, user, db)
        assert quote["available"] == 992 and not quote["funded"]
        with pytest.raises(HTTPException) as duplicate:
            await ai.interpret(*args)
        assert duplicate.value.status_code == 409
        with pytest.raises(HTTPException) as limit:
            await ai.interpret(db, user, f.project.id, uuid.uuid4(), json.dumps(park), "more", [], 40)
        assert limit.value.status_code == 403
        dispatch.assert_awaited_once()


@pytest.mark.parametrize(
    "failure,balance,remaining",
    [
        ("declined", 1000, 80),
        ("invalid", 1000, 72),
        ("timeout", 960, 40),
        ("overrun", 960, 0),
    ],
)
async def test_public_credits_survive_provider_failures(isolated, monkeypatch, failure, balance, remaining):
    f = isolated
    public_settings(monkeypatch, f.user)
    dispatch = AsyncMock()
    if failure == "declined":
        dispatch.return_value = httpx.Response(429)
    elif failure == "timeout":
        dispatch.side_effect = httpx.ReadTimeout("test")
    elif failure == "overrun":
        dispatch.return_value = provider(options(park), {"input_tokens": 20000, "output_tokens": 1500})
    else:
        dispatch.return_value = provider({"bad": True})
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        args = (db, user, f.project.id, uuid.uuid4(), json.dumps(park), "garden", [], 40)
        if failure == "overrun":
            assert (await ai.interpret(*args))["charged"] == 40
        else:
            with pytest.raises(HTTPException):
                await ai.interpret(*args)
        await db.refresh(user)
        state = await ledger.public_budget(db, user)
        assert state["available"] == user.render_credits == balance
        assert state["class_available"] == remaining
        assert state["pending"] == (40 if failure == "timeout" else 0)


async def test_public_account_must_cover_maximum_and_no_extra_search(isolated, monkeypatch):
    f = isolated
    config = public_settings(monkeypatch, f.user)
    dispatch = AsyncMock()
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        user.render_credits = 39
        user.credits_reset_at = datetime.now(timezone.utc)
        await db.commit()
        args = (db, user, f.project.id, uuid.uuid4(), json.dumps(park), "garden", [], 40)
        with pytest.raises(HTTPException) as insufficient:
            await ai.interpret(*args)
        assert insufficient.value.status_code == 403 and user.render_credits == 39
        with pytest.raises(HTTPException) as unauthorised:
            await ai.interpret(*args, research=True)
        assert unauthorised.value.status_code == 422
        config.openai_api_key = ""
        assert not ai.enabled(user)
        assert (await ledger.public_budget(db, user))["class_available"] == 80
        dispatch.assert_not_awaited()


async def test_public_cap_and_account_locks_across_users(isolated, monkeypatch):
    f = isolated
    config = public_settings(monkeypatch, f.user, 40)
    async with f.sessions() as db:
        second = User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@test.invalid", role="admin", full_name="QA", render_credits=45
        )
        db.add(second)
        await db.commit()

    async def attempt(user):
        async with f.sessions() as db:
            try:
                await ledger.reserve_public(db, user, 40, uuid.uuid4(), {})
                await db.commit()
                return 200
            except HTTPException as exc:
                return exc.status_code

    assert sorted(await asyncio.gather(attempt(f.user), attempt(second))) == [200, 403]
    config.studio_public_monthly_credits = 200
    assert sorted(await asyncio.gather(attempt(f.user), attempt(second))) == [200, 409]
    async with f.sessions() as db:
        assert (await db.get(User, second.id)).render_credits == 5
        assert (await db.get(User, f.user.id)).render_credits == 960
        assert (await ledger.public_budget(db, f.user))["class_available"] == 120
        assert not ledger.enrolled(f.user)


def test_month_budget_and_prices():
    a, b = ledger.month_window(datetime(2026, 12, 30, tzinfo=timezone.utc))
    assert (a.day, b.month, b.year) == (1, 1, 2027)
    for token_in, token_out, total in [
        (2500, 500, 8),
        (10000, 3000, 40),
        (20000, 8000, 96),
    ]:
        assert ai.usage_charge({"input_tokens": token_in, "output_tokens": token_out})[1] == total
    assert ai.usage_charge(
        {
            "input_tokens": 1000,
            "output_tokens": 1,
            "input_tokens_details": {"cached_tokens": 1000},
        }
    ) == (4400, 1)
    with pytest.raises(ValueError):
        ai.usage_charge({"input_tokens": -3, "output_tokens": 42})
    for amount in (40, 100, 2):
        ledger.check({"available": amount, "class_available": amount}, amount)
        with pytest.raises(HTTPException):
            ledger.check({"available": amount, "class_available": amount - 1}, amount)
        with pytest.raises(HTTPException):
            ledger.check({"available": amount - 1, "class_available": amount}, amount)


def test_suggestions_preserve_the_court_and_its_roof_and_balcony_geometry():
    plan = {**detailed, "form": "garden court", "balconyStyle": "projecting"}
    design = ai.TYPE.validate_python(plan)
    fields = ai.request_body(design, "timber", [])["text"]["format"]["schema"]["properties"]
    assert not {"form", "roof", "balconyStyle"}.intersection(fields)
    editable = {k: plan[k] for k in fields}
    draft = ai.proposed_design(design, provider({**editable, "cladding": "timber"}).json())
    assert draft.form == "garden court" and draft.cladding == "timber"
    with pytest.raises(ValueError):
        ai.proposed_design(design, provider({**editable, "roof": "gable"}).json())


def test_optional_form_choice_can_go_both_ways_without_changing_measurements():
    block = ai.TYPE.validate_python(detailed)
    schema = ai.request_body(block, "match the shape", [], suggest_form=True)["text"]["format"]["schema"]
    assert schema["properties"]["form"]["enum"] == ["straight block", "garden court"]
    assert not ai.LOCKED.intersection(schema["properties"])
    court_options = {
        **options(detailed),
        "form": "garden court",
        "balconyStyle": "projecting",
    }
    court = ai.proposed_design(block, provider(court_options).json(), suggest_form=True)
    assert court.form == "garden court"
    assert (court.width, court.depth, court.storeys) == (
        block.width,
        block.depth,
        block.storeys,
    )
    original = {**options(detailed), "form": "straight block"}
    assert ai.proposed_design(court, provider(original).json(), suggest_form=True) == block
    with pytest.raises(ValueError):
        ai.proposed_design(block, provider(court_options).json())
    for bad in [{"form": "tower"}, {"storeys": 7}, {"width": 51}, {"form": None}]:
        with pytest.raises(ValueError):
            ai.proposed_design(block, provider({**court_options, **bad}).json(), suggest_form=True)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "invalid",
    [
        building,
        park,
        {**detailed, "storeys": 2},
        {**detailed, "width": 25},
        {**detailed, "depth": 17},
    ],
)
async def test_reject_unsupported_form_choice_before_reservation(monkeypatch, invalid):
    user = SimpleNamespace(id=uuid.uuid4(), role="student")
    settings(monkeypatch, user)
    reserve = AsyncMock()
    monkeypatch.setattr(ledger, "reserve", reserve)
    with pytest.raises(HTTPException) as error:
        await ai.interpret(
            None,
            user,
            uuid.uuid4(),
            uuid.uuid4(),
            json.dumps(invalid),
            "Build this",
            [],
            40,
            suggest_form=True,
        )
    assert error.value.status_code == 422
    reserve.assert_not_awaited()


def test_custom_shape_preserves_dimensions_and_measures_the_union(monkeypatch):
    from app.services.studio_design import checked_building, sculpted_floor_area

    settings(monkeypatch, SimpleNamespace(id=uuid.uuid4()))
    plan = ai.TYPE.validate_python(detailed)
    body = ai.request_body(plan, "Glazed atrium", ["data:image/jpeg;base64,abc"], sculpt=True)
    assert body["store"] is False
    assert body["text"]["format"]["schema"]["properties"]["volumes"]["maxItems"] == 4
    assert body["input"][0]["content"][1]["type"] == "input_image"
    assert plan.name not in body["input"][0]["content"][0]["text"]
    parts = [
        {
            "plan": "rounded",
            "x": 50,
            "z": 32,
            "width": 95,
            "depth": 46,
            "height": 60,
            "midX": 0,
            "midZ": 0,
            "midScale": 100,
            "topX": 0,
            "topZ": 0,
            "topScale": 90,
            "twist": 0,
            "base": "solid",
            "skin": "punched",
            "rhythm": "staggered",
            "colour": "#bf7760",
            "crown": "flat",
        },
        {
            "plan": "oval",
            "x": 50,
            "z": 62,
            "width": 44,
            "depth": 58,
            "height": 100,
            "midX": 0,
            "midZ": 0,
            "midScale": 108,
            "topX": 0,
            "topZ": 0,
            "topScale": 90,
            "twist": 30,
            "base": "colonnade",
            "skin": "curtain wall",
            "rhythm": "staggered",
            "colour": "#63969a",
            "crown": "lantern",
        },
    ]
    spec = dict(use="office", entry="centre", volumes=parts)
    idea = ai.proposed_design(plan, provider(spec).json(), sculpt=True)
    assert idea.name == plan.name and idea.storeys == plan.storeys
    assert idea.form == "sculpted"
    assert sculpted_floor_area(idea) == 855.03
    imported = checked_building(idea.model_dump_json(), dict(width_m=18, depth_m=26, height_meters=19.6))
    assert imported["studio_design"] == idea.model_dump()
    for illegal in [
        dict(width=50),
        dict(volumes=[]),
        dict(volumes=parts * 3),
        dict(volumes=[{**parts[0], "topX": 999}]),
        dict(volumes=[{**parts[0], "script": "ignored"}]),
    ]:
        with pytest.raises(ValueError):
            ai.proposed_design(plan, provider({**spec, **illegal}).json(), sculpt=True)


@pytest.mark.asyncio
@pytest.mark.parametrize(("draft", "suggest_form"), [(park, False), (building, False), (detailed, True)])
async def test_custom_shape_rejects_invalid_requests_before_charging(monkeypatch, draft, suggest_form):
    user = SimpleNamespace(id=uuid.uuid4(), role="student")
    settings(monkeypatch, user)
    reserve = AsyncMock()
    monkeypatch.setattr(ledger, "reserve", reserve)
    with pytest.raises(HTTPException) as error:
        await ai.interpret(
            None,
            user,
            uuid.uuid4(),
            uuid.uuid4(),
            json.dumps(draft),
            "Custom",
            [],
            40,
            sculpt=True,
            suggest_form=suggest_form,
        )
    assert error.value.status_code == 422
    reserve.assert_not_awaited()


@pytest.mark.asyncio
async def test_reverse_uses_a_dedicated_service_and_only_clean_image_bytes(monkeypatch):
    post = AsyncMock(
        return_value=httpx.Response(
            200,
            request=httpx.Request("POST", "https://example.org"),
            json={
                "responses": [
                    {
                        "webDetection": {
                            "webEntities": [{"description": "Gallery"}],
                            "pagesWithMatchingImages": [{"url": "https://untrusted.invalid"}],
                        }
                    }
                ]
            },
        )
    )
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    assert await ai.refs.reverse_labels("data:image/jpeg;base64,photo", "dedicated") == ["Gallery"]
    assert post.await_args.kwargs["headers"] == {"X-Goog-Api-Key": "dedicated"}
    assert post.await_args.kwargs["json"] == {
        "requests": [
            {
                "image": {"content": "photo"},
                "features": [{"type": "WEB_DETECTION", "maxResults": 6}],
            }
        ]
    }


def test_reference_candidates_must_be_search_thumbnails_and_confident():
    thumb = "https://images.openai.com/static-rsc-4/abcdefghijklmnop123456"
    result = {
        "type": "image_result",
        "source_website_url": "https://example.org/view",
        "thumbnail_url": thumb,
    }
    reply = provider({"landmark": "Museum", "confident": True}).json()
    reply["output"].append(
        {
            "type": "web_search_call",
            "status": "completed",
            "results": [
                {**result, "thumbnail_url": "https://example.org/other"},
                {**result, "source_website_url": "javascript:example()"},
                result,
                result,
            ],
        }
    )
    assert ai.refs.candidates(reply) == (
        "Museum",
        [("https://example.org/view", thumb)],
    )
    reply["output"][0]["content"][0]["text"] = json.dumps({"landmark": "Museum", "confident": False})
    assert ai.refs.candidates(reply) == ("", [])


@pytest.mark.asyncio
async def test_automatic_reference_search_uses_one_reservation_and_only_returned_sources(isolated, monkeypatch):
    f = isolated
    settings(monkeypatch, f.user)
    lookup = provider({"landmark": "Museum", "confident": True})
    body = lookup.json()
    body["output"].append({"type": "web_search_call", "status": "completed", "results": []})
    search = httpx.Response(200, request=lookup.request, json=body)
    refs = [ai.refs.Reference("https://example.org/a", "data:image/jpeg;base64,aaa")]
    monkeypatch.setattr(ai.refs, "download_views", AsyncMock(return_value=("Museum", refs)))
    reverse = AsyncMock()
    monkeypatch.setattr(ai.refs, "reverse_labels", reverse)
    view = dict(number=1, view="side", feature="Repeated bays")
    idea = provider(
        dict(
            use="office",
            entry="centre",
            volumes=[
                {
                    "plan": "rounded",
                    "x": 50,
                    "z": 32,
                    "width": 95,
                    "depth": 46,
                    "height": 60,
                    "midX": 0,
                    "midZ": 0,
                    "midScale": 100,
                    "topX": 0,
                    "topZ": 0,
                    "topScale": 90,
                    "twist": 0,
                    "base": "solid",
                    "skin": "punched",
                    "rhythm": "staggered",
                    "colour": "#bf7760",
                    "crown": "flat",
                }
            ],
            views=[view, view, {**view, "number": 3, "view": "roof"}],
            check="Check the roof.",
        )
    )
    dispatch = AsyncMock(side_effect=[search, idea])
    monkeypatch.setattr(ai, "dispatch", dispatch)
    raw = BytesIO()
    Image.new("RGB", (48, 48)).save(raw, format="JPEG")
    photo = SimpleNamespace(read=AsyncMock(return_value=raw.getvalue()))
    async with f.sessions() as db:
        args = (
            db,
            f.user,
            f.project.id,
            uuid.uuid4(),
            json.dumps({**detailed, "storeys": 10}),
            "Private brief",
            [photo],
            40,
        )
        with pytest.raises(HTTPException):
            await ai.interpret(*args, sculpt=True, research=True, reverse=True)
        dispatch.assert_not_awaited()
        assert await db.scalar(select(ApiUsageLog)) is None
        answer = await ai.interpret(*args, sculpt=True, research=True)
        reverse.assert_not_awaited()
        assert answer["design"]["storeys"] == 10
        assert answer["research"]["views"] == [
            dict(view="side", feature="Repeated bays", source="https://example.org/a")
        ]
        assert answer["charged"] == 18
        row = await db.scalar(select(ApiUsageLog))
        assert row.metadata_["search_calls"] == 1
        assert row.input_tokens == 5000 and row.output_tokens == 1000
        assert row.metadata_["provider_cost_tenths_micro_usd"] == 900000
        assert "Private brief" not in str(dispatch.await_args_list[0].args[0])
        assert "Private brief" in str(dispatch.await_args_list[1].args[0])
        assert "data:image" not in str(row.metadata_)
        with pytest.raises(HTTPException) as duplicate:
            await ai.interpret(*args, sculpt=True, research=True)
        assert duplicate.value.status_code == 409 and dispatch.await_count == 2


def sample_sculpture():
    part = dict(
        plan="oval",
        x=30,
        z=45,
        width=48,
        depth=80,
        height=100,
        midX=0,
        midZ=0,
        midScale=100,
        topX=0,
        topZ=0,
        topScale=100,
        twist=0,
        base="splayed",
        skin="arched balconies",
        rhythm="regular",
        colour="#ffeeaa",
        crown="lantern",
    )
    return ai.proposed_design(
        ai.TYPE.validate_python({**detailed, "storeys": 10}),
        provider(dict(use="mixed use", entry="centre", volumes=[part, {**part, "x": 70}])).json(),
        sculpt=True,
    )


def test_circled_changes_are_confined_to_the_picked_part_and_roundtrip():
    from app.services.studio_design import checked_building, sculpted_floor_area

    model = sample_sculpture()
    target = ai.studio_revision.Target(wing=1, level=1, bearing=175)

    def revise(feature, value):
        return ai.studio_revision.apply(model, target, dict(feature=feature, value=value))

    for feature, value in (
        ("skin", "punched"),
        ("crown", "vault"),
        ("base", "solid"),
        ("colour", "#aa1188"),
        ("rhythm", "wave"),
    ):
        revised = revise(feature, value)
        assert revised.volumes[0] == model.volumes[0]
        assert revised.volumes[1].model_dump() == {
            **model.volumes[1].model_dump(),
            feature: value,
        }
        assert revised.storeys == 10
    updated = revise("entrance", "pointed arch")
    assert not model.portal and updated.volumes == model.volumes
    assert updated.portal.bearing == 175 and updated.portal.wing == 1
    assert sculpted_floor_area(model) == sculpted_floor_area(updated)
    info = checked_building(
        updated.model_dump_json(),
        dict(width_m=model.depth, depth_m=model.width, height_meters=35.6),
    )
    assert ai.TYPE.validate_python(info["studio_design"]) == updated
    assert ai.studio_revision.apply(updated, target, dict(feature="entrance", value="remove")) == model
    for feature, value in (
        ("height", "30"),
        ("unsupported", ""),
        ("skin", "invented"),
        ("crown", "lantern"),
    ):
        with pytest.raises(ValueError):
            revise(feature, value)


@pytest.mark.asyncio
async def test_revision_validates_before_charging_and_sends_only_one_marked_request(isolated, monkeypatch):
    f = isolated
    settings(monkeypatch, f.user)
    dispatch = AsyncMock(
        side_effect=[
            provider(dict(feature="entrance", value="pointed arch")),
            provider(dict(feature="unsupported", value="")),
        ]
    )
    monkeypatch.setattr(ai, "dispatch", dispatch)
    model = sample_sculpture()
    raw = BytesIO()
    Image.new("RGB", (60, 60), "red").save(raw, format="JPEG")
    file = SimpleNamespace(read=AsyncMock(return_value=raw.getvalue()))
    mark = dict(wing=1, level=1, bearing=2)
    async with f.sessions() as db:
        args = (
            db,
            f.user,
            f.project.id,
            uuid.uuid4(),
            model.model_dump_json(),
            "Add the distinctive entrance arch",
            [],
            40,
        )
        options = dict(sculpt=True, marked_view=file, target=json.dumps(mark))
        for wrong in [
            dict(target=None),
            dict(marked_view=None),
            dict(target=json.dumps({**mark, "wing": 3})),
            dict(target=json.dumps({**mark, "level": 11})),
            dict(target="{}"),
            dict(research=True),
        ]:
            with pytest.raises(HTTPException) as err:
                await ai.interpret(*args, **{**options, **wrong})
            assert err.value.status_code == 422
        dispatch.assert_not_awaited()
        assert await db.scalar(select(ApiUsageLog)) is None
        answer = await ai.interpret(*args, **options)
        assert answer["charged"] == 8 and answer["design"]["portal"]["wing"] == 1
        content = dispatch.await_args.args[0]["input"][0]["content"]
        assert json.loads(content[0]["text"])["selection"] == mark
        assert "volumes" in json.loads(content[0]["text"])["current"]
        assert content[1]["image_url"].startswith("data:image/jpeg")
        row = await db.scalar(select(ApiUsageLog))
        assert row.metadata_["revision"] and "data:image" not in str(row.metadata_)
        with pytest.raises(HTTPException) as duplicate:
            await ai.interpret(*args, **options)
        assert duplicate.value.status_code == 409 and dispatch.await_count == 1
        with pytest.raises(HTTPException, match="Credits released"):
            await ai.interpret(*args[:3], uuid.uuid4(), *args[4:], **options)
        assert await db.scalar(select(ApiUsageLog).where(ApiUsageLog.status == "refunded_pending"))


def test_reference_privacy():
    pixels = BytesIO()
    im = Image.new("RGB", (1024, 640))
    exif = im.getexif()
    exif[271] = "hidden metadata"
    im.save(pixels, "JPEG", exif=exif)
    raw = base64.b64decode(ai.pixel_reference(pixels.getvalue()).split(",")[1])
    with Image.open(BytesIO(raw)) as image:
        assert image.size == (512, 320) and not image.getexif()
    for invalid in (b"broken", pixels.getvalue() + bytes(ai.MAX_BYTES)):
        with pytest.raises(HTTPException):
            ai.pixel_reference(invalid)


@pytest.mark.parametrize("plan", [building, detailed, park])
def test_only_editable_parameters_are_returned(plan):
    design = ai.TYPE.validate_json(json.dumps(plan))
    payload = ai.request_body(design, "A community project", ["image"])
    assert plan["name"] not in json.dumps(payload["input"])
    assert payload["store"] is False and "tools" not in payload
    schema = payload["text"]["format"]["schema"]
    assert set(schema["properties"]) == set(schema["required"]) == set(options(plan))
    assert ai.proposed_design(design, provider(options(plan)).json()).model_dump() == plan
    for override in (
        dict(width=44),
        dict(kind="building"),
        dict(colour="bad"),
        dict(code="js"),
    ):
        with pytest.raises(ValueError):
            ai.proposed_design(design, provider({**options(plan), **override}).json())


@pytest.mark.asyncio
async def test_closed_unless_enrolled_and_quoted(monkeypatch):
    user = SimpleNamespace(id=uuid.uuid4(), role="editor")
    config = settings(monkeypatch, user)
    dispatch = AsyncMock()
    monkeypatch.setattr(ai, "dispatch", dispatch)

    async def call(maximum=40, files=None):
        await ai.interpret(
            None,
            user,
            "test",
            uuid.uuid4(),
            json.dumps(park),
            "test",
            files or [],
            maximum,
        )

    with pytest.raises(HTTPException):
        await call(39)
    with pytest.raises(HTTPException):
        await call(files=[None] * 5)
    config.studio_pilot_users.clear()
    with pytest.raises(HTTPException):
        await call()
    dispatch.assert_not_awaited()


@pytest.mark.asyncio
async def test_quote_matches_provider_and_ledger_and_rejects_stale_models(isolated, monkeypatch):
    from app.api.v1 import model_library

    f = isolated
    config = settings(monkeypatch, f.user)
    config.studio_astra_model = "gpt-6.2-astra"
    monkeypatch.setattr(model_library, "get_settings", lambda: config)
    dispatch = AsyncMock(return_value=provider(options(detailed), {"input_tokens": 659, "output_tokens": 78}))
    monkeypatch.setattr(ai, "dispatch", dispatch)
    monkeypatch.setattr(model_library, "check_project_permission", AsyncMock())
    async with f.sessions() as db:
        quote = await model_library.studio_quote(f.project.id, f.user, db)
        assert quote["model"] == "gpt-6.2-astra"
        args = (
            db,
            f.user,
            f.project.id,
            uuid.uuid4(),
            json.dumps(detailed),
            "match brick",
            [],
            quote["maximum"],
        )
        for other in ("gpt-6.3-astra", "not-allowed"):
            with pytest.raises(HTTPException) as error:
                await ai.interpret(*args, other)
            assert error.value.status_code == 409
        dispatch.assert_not_awaited()
        assert await db.scalar(select(ApiUsageLog)) is None
        result = await ai.interpret(*args, quote["model"])
        assert result["charged"] == 2
        assert dispatch.await_args.args[0]["model"] == quote["model"]
        row = await db.scalar(select(ApiUsageLog))
        assert row.metadata_["model"] == quote["model"]
        assert row.metadata_["provider_cost_tenths_micro_usd"] == 83920
        assert (await ledger.budget(db, f.user))["available"] == 798


@pytest.mark.asyncio
async def test_interpret_and_render_share_one_allowance(isolated, monkeypatch):
    f = isolated
    settings(monkeypatch, f.user)
    dispatch = AsyncMock(return_value=provider({**options(park), "trees": 20}))
    monkeypatch.setattr(ai, "dispatch", dispatch)
    request = uuid.uuid4()
    async with f.sessions() as db:

        async def send():
            return await ai.interpret(
                db,
                f.user,
                f.project.id,
                request,
                json.dumps(park),
                "more trees",
                [],
                40,
            )

        answer = await send()
        assert answer["charged"] == 8 and answer["design"]["trees"] == 20
        with pytest.raises(HTTPException) as caught:
            await send()
        assert caught.value.status_code == 409 and dispatch.await_count == 1
        await db.rollback()
        user = await db.get(User, f.user.id)
        image = await direct._reserve_direct_render(
            db,
            user,
            token_cost=792,
            daily_cap=0,
            prompt="test",
            project_id=f.project.id,
        )
        assert (await ledger.budget(db, user))["available"] == 0
        assert user.render_credits == 1000
        await direct._refund_direct_reservation(db, user, image, unknown=True, detail="test")
        state = await ledger.budget(db, user)
        assert state["available"] == 792 and state["class_available"] == 39200
        assert user.render_credits == 1000


@pytest.mark.asyncio
async def test_race_for_last_credits_and_class_limit(isolated, monkeypatch):
    f = isolated
    config = settings(monkeypatch, f.user)

    async def attempt(kind, amount):
        async with f.sessions() as db:
            try:
                row = await ledger.reserve(db, f.user, kind, amount, uuid.uuid4(), {})
                await db.commit()
                return row.id
            except HTTPException as exc:
                assert exc.status_code == 403
                return None

    await attempt(ledger.IMAGE, 760)
    result = await asyncio.gather(attempt(ledger.DESIGN, 30), attempt(ledger.IMAGE, 30))
    assert result.count(None) == 1
    async with f.sessions() as db:
        row = await db.get(ApiUsageLog, next(value for value in result if value))
        row.credits_used = 18
        row.status = "charged"
        await db.commit()
        assert (await ledger.budget(db, f.user))["available"] == 22
        other = SimpleNamespace(id=uuid.uuid4())
        assert (await ledger.budget(db, other))["available"] == 800
    config.studio_funded_credits = 799
    assert not await attempt(ledger.IMAGE, 22)
    config.studio_funded_credits = 800
    assert await attempt(ledger.DESIGN, 22)


@pytest.mark.asyncio
async def test_unavailable_model_releases_hold_and_keeps_provider_details_private(isolated, monkeypatch):
    f = isolated
    settings(monkeypatch, f.user)
    dispatch = AsyncMock(
        return_value=httpx.Response(
            403,
            json={"error": {"message": "private project ID", "code": "model_not_found"}},
        )
    )
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        with pytest.raises(HTTPException) as exc:
            await ai.interpret(
                db,
                f.user,
                f.project.id,
                uuid.uuid4(),
                json.dumps(detailed),
                "Like the photo",
                [],
                40,
                suggest_form=True,
            )
        assert exc.value.status_code == 503
        assert "model is unavailable" in exc.value.detail
        assert "private project ID" not in exc.value.detail
        state = await ledger.budget(db, f.user)
        assert state["available"] == 800 and state["pending"] == 0
        row = await db.scalar(select(ApiUsageLog))
        assert row.status == "released" and row.credits_used == 0
        assert row.metadata_["suggest_form"] is True
    dispatch.assert_awaited_once()


@pytest.mark.asyncio
async def test_uncertain_provider_holds_once(isolated, monkeypatch):
    f = isolated
    settings(monkeypatch, f.user)
    dispatch = AsyncMock(side_effect=httpx.ReadTimeout("test"))
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        for expected in [503, 409]:
            with pytest.raises(HTTPException) as exc:
                await ai.interpret(
                    db,
                    f.user,
                    f.project.id,
                    uuid.uuid4(),
                    json.dumps(building),
                    "secret brief",
                    [],
                    40,
                )
            assert exc.value.status_code == expected
        state = await ledger.budget(db, f.user)
        assert state["available"] == 760 and state["pending"] == 40
        row = await db.scalar(select(ApiUsageLog))
        assert row.status == "uncertain" and "secret brief" not in str(row.metadata_)
    dispatch.assert_awaited_once()


@pytest.mark.asyncio
async def test_future_periods_require_new_approval_and_overrun_pauses_funding(isolated, monkeypatch):
    f = isolated
    config = settings(monkeypatch, f.user)
    monkeypatch.setattr(
        ai,
        "dispatch",
        AsyncMock(return_value=provider(options(park), {"input_tokens": 20000, "output_tokens": 1500})),
    )
    async with f.sessions() as db:
        result = await ai.interpret(db, f.user, f.project.id, uuid.uuid4(), json.dumps(park), "garden", [], 40)
        assert result["charged"] == 40
        state = await ledger.budget(db, f.user)
        assert state["available"] == 760 and state["class_available"] == 0
        next_month = await ledger.budget(db, f.user, state["resets"])
        assert next_month["available"] == 800 and next_month["class_available"] == 0
        config.studio_funded_month = state["resets"].strftime("%Y-%m")
        assert (await ledger.budget(db, f.user, state["resets"]))["class_available"] == 40000


@pytest.mark.asyncio
@pytest.mark.parametrize("activity,cost,jobs", [(ledger.IMAGE, 100, 8), (ledger.DESIGN, 40, 20)])
async def test_spend_entire_allowance_in_either_activity(isolated, monkeypatch, activity, cost, jobs):
    f = isolated
    settings(monkeypatch, f.user)
    async with f.sessions() as db:
        for index in range(jobs):
            row = await ledger.reserve(db, f.user, activity, cost, uuid.uuid4(), {})
            row.status = "charged"
            await db.commit()
        assert (await ledger.budget(db, f.user))["available"] == 0
        with pytest.raises(HTTPException):
            await ledger.reserve(db, f.user, ledger.IMAGE, 1, uuid.uuid4(), {})


async def test_park_quote_and_charge_are_separate_from_admin_and_legacy_budgets(isolated, monkeypatch):
    from app.api.v1 import model_library

    f = isolated
    config = public_settings(monkeypatch, f.user, 0)
    config.studio_park_monthly_credits = 1000
    config.astra_building_monthly_credits = 1000
    monkeypatch.setattr(model_library, "get_settings", lambda: config)
    permission = AsyncMock()
    monkeypatch.setattr(model_library, "check_project_permission", permission)
    dispatch = AsyncMock(return_value=provider({**options(park), "trees": 19}))
    monkeypatch.setattr(ai, "dispatch", dispatch)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        assert await model_library.studio_quote(f.project.id, user, db) == {"enabled": False}
        quote = await model_library.studio_quote(f.project.id, user, db, kind="park")
        assert quote["enabled"] and quote["funded"] and quote["maximum"] == 40
        permission.assert_awaited_once_with(f.project.id, user, db, required="editor")
        # A park quote never authorizes a different kind of request.
        with pytest.raises(HTTPException) as denied:
            await ai.interpret(db, user, f.project.id, uuid.uuid4(), json.dumps(building), "tower", [], 40)
        assert denied.value.status_code == 403
        answer = await ai.interpret(db, user, f.project.id, uuid.uuid4(), json.dumps(park), "more trees", [], 40)
        assert answer["charged"] == 8 and user.render_credits == 992
        assert (await ledger.public_budget(db, user, park=True))["class_available"] == 992
        assert (await ledger.public_budget(db, user, architecture=True))["class_available"] == 1000
        config.studio_public_monthly_credits = 99
        assert (await ledger.public_budget(db, user))["class_available"] == 99
        config.studio_park_monthly_credits = 47
        quote = await model_library.studio_quote(f.project.id, user, db, kind="park")
        assert not quote["funded"]
        with pytest.raises(HTTPException) as capped:
            await ai.interpret(db, user, f.project.id, uuid.uuid4(), json.dumps(park), "again", [], 40)
        assert capped.value.status_code == 403
        config.studio_park_monthly_credits = 0
        assert await model_library.studio_quote(f.project.id, user, db, kind="park") == {"enabled": False}
        assert user.render_credits == 992
        dispatch.assert_awaited_once()


async def test_enabling_park_limit_counts_prior_park_spend_and_does_not_bypass_holds(isolated, monkeypatch):
    f = isolated
    config = public_settings(monkeypatch, f.user, 100)
    async with f.sessions() as db:
        user = await db.get(User, f.user.id)
        row = await ledger.reserve_public(db, user, 40, uuid.uuid4(), {"kind": "park"})
        await db.commit()
        config.studio_park_monthly_credits = 1000
        assert (await ledger.public_budget(db, user, park=True))["class_available"] == 960
        assert (await ledger.public_budget(db, user))["class_available"] == 100
        with pytest.raises(HTTPException) as held:
            await ledger.reserve_public(db, user, 40, uuid.uuid4(), {"kind": "building"})
        assert held.value.status_code == 409
        row.status = "overrun"
        await db.commit()
        assert (await ledger.public_budget(db, user, park=True))["class_available"] == 0
        assert (await ledger.public_budget(db, user))["class_available"] == 100
        config.classroom_release = True
        assert ledger.public_limit(park=True) == 0
