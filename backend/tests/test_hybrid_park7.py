"""Use the same fresh-schema harness as the other PostgreSQL integration tests."""

import json
import os
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from app.api.v1 import site_zones
from app.core.database import get_db
from app.core.security import get_current_user, require_auth
from app.models.models import User, ZoneHistory
from app.services.studio_design import validate_studio_zone
from tests.test_render_attempts import isolated as render_attempt_fixture

isolated = render_attempt_fixture

STYLES = ("memorial", "parterre", "promenade", "pond", "commons")


def test_park7_is_bounded_and_requires_a_drawn_zone():
    from tests.test_studio_design import park

    shape = [[-114, 51], [-113.9995, 51], [-113.9995, 51.0004], [-114, 51.0004]]
    planting = dict(outline=[100] * 8, hedge="border", hedgeHeight=42, treeForm="natural", palette="formal")
    recipe = dict(park, hybrid7="memorial", landscape=planting)
    props = dict(studio_park_outline=True, studio_design=recipe)
    for style in (*STYLES, "custom"):
        validate_studio_zone("green_space", dict(props, studio_design=dict(recipe, hybrid7=style)), shape)
    with pytest.raises(ValueError, match="boundary"):
        validate_studio_zone("green_space", dict(studio_design=recipe), shape)
    for bad in (dict(hybrid7="other"), dict(hybrid7=None), dict(pathWidth=0), dict(landscape={})):
        with pytest.raises(ValueError):
            validate_studio_zone("green_space", dict(props, studio_design=dict(recipe, **bad)), shape)


@pytest.mark.asyncio
async def test_exported_park7_drafts_through_zone_api(isolated):
    """Exercise actual browser-generated payloads, with a distinct DB session per request."""
    folder = os.getenv("PARK7_TEST_DRAFTS")
    if not folder:
        pytest.skip("Run scripts/hybrid-park-qa/qa.mjs and set PARK7_TEST_DRAFTS to the result.")
    async with isolated.sessions() as db:
        connection = await db.connection()
        await connection.run_sync(ZoneHistory.__table__.create)
        await db.commit()
    app = FastAPI()
    app.include_router(site_zones.router, prefix="/site-zones")

    async def db_session():
        async with isolated.sessions() as db:
            yield db

    async def owner(db=Depends(get_db)):
        return await db.get(User, isolated.user.id)

    app.dependency_overrides[get_db] = db_session
    app.dependency_overrides[require_auth] = owner
    app.dependency_overrides[get_current_user] = owner
    url = f"/site-zones/projects/{isolated.project.id}/zones"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for style in (*STYLES, "custom"):
            zone_id = None
            for factor in (100, 75, 125, 100):
                source = "pond" if style == "custom" else style
                data = json.loads((Path(folder) / f"{source}-{factor}.json").read_text())
                if style == "custom":
                    recipe = data["properties"]["studio_design"]
                    recipe.update(hybrid7="custom", centre="rill", benches=3, trees=11)
                    recipe["landscape"]["outline"] = list(range(51, 83))
                if zone_id is None:
                    response = await client.post(url, json=data)
                    assert response.status_code == 201, response.text[:350]
                    zone_id = response.json()["id"]
                else:
                    response = await client.put(f"/site-zones/{zone_id}", json=data)
                    assert response.status_code == 200, response.text[:350]
                result = await client.get(url)
                assert result.status_code == 200
                saved = [item for item in result.json() if item["id"] == zone_id]
                assert len(saved) == 1
                assert saved[0]["properties"]["studio_design"] == data["properties"]["studio_design"]
                assert saved[0]["properties"]["studio_park_outline"] is True
                assert saved[0]["coordinates"] == data["coordinates"]
            # Reuse the plot for the next, independent fixture.
            response = await client.delete(f"/site-zones/{zone_id}")
            assert response.status_code == 204
