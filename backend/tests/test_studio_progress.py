"""The progress endpoint reads the authenticated caller's own hold, never another project's."""

import json
import uuid
from unittest.mock import AsyncMock

import httpx
from fastapi import Response

from app.api.v1 import model_library as api
from app.services import studio_interpreter as ai
from tests.test_studio_interpreter import isolated, public_settings, provider  # noqa: F401
from tests.test_studio_landmarks import detailed, idea, photo


async def test_progress_during_photo_generation(isolated, monkeypatch):  # noqa: F811
    f = isolated
    public_settings(monkeypatch, f.user)
    access = AsyncMock()
    monkeypatch.setattr(api, "check_project_permission", access)
    request_id = uuid.uuid4()

    async def stage(project_id=f.project.id, token=request_id):
        async with f.sessions() as db:
            response = Response()
            body = await api.studio_progress(project_id, token, response, f.user, db)
            assert response.headers["Cache-Control"] == "private, no-store"
            access.assert_awaited_with(project_id, f.user, db, required="editor")
            assert set(body) == {"stage"}
            return body["stage"]

    async def dispatch(body):
        if body.get("tools"):
            assert await stage() == "research"
            assert await stage(uuid.uuid4()) == "preparing"
            assert await stage(token=uuid.uuid4()) == "preparing"
            return provider({"landmark": "Museum", "confident": True})
        assert await stage() == "design"
        return provider(idea())

    async def download(*args):
        assert await stage() == "references"
        return ("Museum", [])

    monkeypatch.setattr(ai, "dispatch", dispatch)
    monkeypatch.setattr(ai.refs, "download_views", download)
    assert await stage() == "preparing"
    async with f.sessions() as db:
        answer = await ai.interpret(
            db,
            f.user,
            f.project.id,
            request_id,
            json.dumps(detailed),
            "Make this museum",
            [photo()],
            40,
            sculpt=True,
            building_match=True,
            estimate="width,depth,storeys",
            research=True,
        )
        assert answer["charged"] == 16
    assert await stage() == "finishing"


async def test_ownership_and_compact_bow_match(isolated, monkeypatch):  # noqa: F811
    f = isolated
    config = public_settings(monkeypatch, f.user)
    monkeypatch.setattr(api, "get_settings", lambda: config)
    # Elevated permissions in someone else's project must not enable automatic imports.
    monkeypatch.setattr(
        api, "check_project_permission", AsyncMock(return_value="owner")
    )
    lookup = provider(
        {"landmark": "The Bow, Calgary", "confident": True},
        {
            "input_tokens": 7850,
            "output_tokens": 50,
            "input_tokens_details": {"cache_write_tokens": 4670},
        },
    )
    body = lookup.json()
    page = "https://www.waltersgroupinc.com/project/the-bow/"
    body["output"].append(
        {
            "type": "web_search_call",
            "status": "completed",
            "results": [{"url": page, "snippet": "The Bow in Calgary has 58 storeys."}],
        }
    )
    dispatch = AsyncMock(
        side_effect=[
            httpx.Response(200, request=lookup.request, json=body),
            provider(idea(storeys=20)),
        ]
    )
    monkeypatch.setattr(ai, "dispatch", dispatch)
    download = AsyncMock()
    monkeypatch.setattr(ai.refs, "download_views", download)
    async with f.sessions() as db:
        assert (await api.studio_quote(f.project.id, f.user, db))["save_to_library"]
        assert not (await api.studio_quote(uuid.uuid4(), f.user, db))["save_to_library"]
        answer = await ai.interpret(
            db,
            f.user,
            f.project.id,
            uuid.uuid4(),
            json.dumps(detailed),
            "Build The Bow in Calgary",
            [photo()],
            40,
            sculpt=True,
            building_match=True,
            estimate="width,depth,storeys",
            research=True,
        )
        download.assert_not_awaited()
        assert dispatch.await_count == 2
        payload = dispatch.await_args.args[0]
        assert 1280 <= payload["max_output_tokens"] < 1600
        assert "58 storeys" in json.dumps(payload)
        assert answer["research"]["dimension_sources"] == [page]
        assert answer["research"]["views"] == []
        assert answer["design"]["storeys"] == 20
        assert answer["charged"] <= 40
