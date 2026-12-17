import asyncio

import httpx
from shapely.geometry import box, mapping

from app.services import documentary_geography as geo


def row(*coords):
    return {"multipolygon": mapping(box(*coords)), "bldg_code_desc": "Commercial"}


def test_true_north_screen_edges_and_separate_dry_west():
    city = [row(-114.1, 50.9, -113.9, 51.1)]
    water = [row(-113.997, 51.002, -113.996, 51.003)]
    roofs = [row(-114.002, 50.999, -114.001, 51.001)]
    facts = geo.analyse(-114, 51, city, water, roofs)
    assert list(facts) == ["north", "east", "south", "west"]
    assert [a["mapped_water"] for a in facts.values()] == [True, True, False, False]
    assert facts["west"]["distance_m"] == 70
    assert "No water is mapped" in geo.brief(facts["west"])
    assert "No water is mapped" not in geo.brief(facts["north"])
    assert geo.analyse(-114, 51, [], [], roofs) == {}
    assert geo.analyse(-114, 51, city, [], []) == {}
    assert geo.brief(None) == ""


def test_unknown_coverage_is_not_dry_land(monkeypatch):
    async def unavailable(*args):
        raise httpx.ReadTimeout("offline")

    monkeypatch.setattr(geo, "_fetch", unavailable)
    assert asyncio.run(geo.load_geography(-114, 51)) == {}
    assert asyncio.run(geo.load_geography(-120, 48)) == {}
