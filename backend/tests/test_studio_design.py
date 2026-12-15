import json
import uuid
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import UploadFile

from app.services.studio_design import checked_building, validate_studio_zone

building = dict(
    version=1,
    name="Corner",
    kind="building",
    colour="#413722",
    width=26,
    depth=18,
    use="residential",
    storeys=5,
    roof="terrace",
    balconies=True,
    entry="centre",
)
detailed = {
    **building,
    "version": 2,
    "cladding": "brick",
    "balconyStyle": "recessed",
    "eaves": "timber",
}
park = dict(
    version=1,
    name="Square",
    kind="park",
    colour="#443322",
    width=42,
    depth=36,
    centre="fountain",
    path="loop",
    pathWidth=3,
    trees=16,
    benches=6,
    beds=True,
)


def test_measurements_and_limits():
    measured = dict(width_m=18, depth_m=26, height_meters=19.6)
    meta = checked_building(json.dumps(building), measured)
    assert meta["width_m"] == 26 and meta["depth_m"] == 18
    for changes in [
        dict(storeys=21),
        dict(depth=20),
        dict(storeys=4),
        dict(photo="untrusted"),
    ]:
        with pytest.raises(ValueError):
            checked_building(json.dumps({**building, **changes}), measured)


def test_outline_park_reopens_without_changing_legacy_rectangle_rules():
    from app.services.studio_design import check_studio_revision

    def ring(points):
        return [[x / 111320, y / 111320] for x, y in points]

    props = {"studio_park_outline": True, "studio_design": park}
    corners = ring([(0, 0), (65, 0), (65, 28), (30, 28), (30, 52), (0, 52)])
    validate_studio_zone("green_space", props, corners + [corners[0]])
    validate_studio_zone("green_space", props, corners[:3])
    check_studio_revision(props, {**props, "studio_design": {**park, "trees": 6}})
    with pytest.raises(ValueError):
        check_studio_revision(props, {"studio_design": park})
    for invalid in (
        [(0, 0), (50, 0), (50, 6), (0, 6)],
        [(0, 0), (55, 40), (0, 40), (50, 0)],
        [(0, 0), (250, 0), (250, 80)],
        [(0, 0), (40, 0), (40, 40), (40, 40)],
    ):
        with pytest.raises(ValueError):
            validate_studio_zone("green_space", props, ring(invalid))
    with pytest.raises(ValueError):
        validate_studio_zone("green_space", {"studio_design": park}, corners)
    with pytest.raises(ValueError):
        validate_studio_zone("green_space", {"studio_park_outline": True}, corners)


def test_park_placement_and_rotation():
    ring = [[x / 111320, y / 111320] for x, y in [(0, 0), (0, 42), (-36, 42), (-36, 0)]]
    props = {"studio_design": park}
    validate_studio_zone("green_space", props, ring)
    validate_studio_zone("green_space", props, ring + [ring[0]])
    with pytest.raises(ValueError):
        validate_studio_zone("building", props, ring)
    with pytest.raises(ValueError):
        validate_studio_zone("green_space", props, ring[:-1])
    for changes in [
        dict(trees=200),
        dict(width=32),
        dict(centre="other"),
        dict(benches=-1),
    ]:
        with pytest.raises(ValueError):
            validate_studio_zone("green_space", {"studio_design": {**park, **changes}}, ring)


@pytest.mark.asyncio
async def test_private_model_import_keeps_design_and_storeys(monkeypatch):
    from app.api.v1 import model_library as api
    from app.services import glb_import

    monkeypatch.setattr(api, "check_project_permission", AsyncMock())
    monkeypatch.setattr(glb_import, "store_glb", MagicMock())
    monkeypatch.setattr(
        glb_import,
        "inspect_glb",
        lambda *a: dict(width_m=18, depth_m=26, height_meters=19.6),
    )
    db = SimpleNamespace(add=MagicMock(), flush=AsyncMock(), commit=AsyncMock())
    result = await api.import_glb(
        uuid.uuid4(),
        UploadFile(filename="custom.glb", file=BytesIO(b"test")),
        "Corner",
        "metres",
        SimpleNamespace(id=uuid.uuid4()),
        db,
        None,
        json.dumps(building),
    )
    assert result["studio_design"] == building
    assert result["floor_count"] == 5
    assert result["width_m"] == 26
    assert result["source_kind"] == "imported_glb"


def test_design_revision_protection():
    from app.services.studio_design import check_studio_revision

    props = {"studio_design": building, "user_generated_source_id": "source"}
    check_studio_revision(props, {**props, "rotation": 90})
    with pytest.raises(ValueError):
        check_studio_revision(props, {**props, "studio_design": {**building, "storeys": 7}})
    with pytest.raises(ValueError):
        check_studio_revision(props, {})
    check_studio_revision({"studio_design": park}, {"studio_design": {**park, "trees": 1}})
    with pytest.raises(ValueError):
        check_studio_revision({"studio_design": park}, {"studio_design": {**park, "width": 35}})


@pytest.mark.parametrize(
    "plan,area",
    [
        (building, 25.52 * 16.21 * 5),
        ({**detailed, "form": "garden court", "balconyStyle": "projecting"}, 814.26),
        (detailed, 25.52 * 16.81 * 5 - 2 * (25.52 / 7 - 0.48) * 1.5 * 4),
    ],
)
def test_creator_report_uses_matching_enclosed_floors_once_and_no_invented_units(plan, area):
    from tests.test_student_report import zone, snapshot, values, rectangle
    from app.services.student_report import analyze_snapshot

    source = str(uuid.uuid4())
    meta = checked_building(
        json.dumps(plan),
        dict(width_m=18, depth_m=26, height_meters=19.6, source_sha256="c" * 64),
    )
    model = SimpleNamespace(
        id=uuid.uuid4(),
        name="Corner",
        footprint=rectangle(),
        floor_count=5,
        height_meters=19.6,
        specifications={
            "imported_glb": meta,
            "user_generated_model": {"source_building_id": source},
        },
    )
    placed = zone(
        "building",
        user_generated_source_id=source,
        studio_design=plan,
        native_plot_axes=True,
    )
    placed.building_id = model.id
    placed.building_ids = [model.id]
    report = analyze_snapshot(snapshot([placed], [model]))
    result = values(report)
    assert result["building_count"] == 1
    assert result["residential_units"] is None
    assert result["gfa_m2"] == pytest.approx(area, abs=0.01)
    assert "Creator estimate" in report["building_schedule"][0]["floor_area_m2"]["basis"]
    placed.properties["user_generated_source_id"] = "another revision"
    assert values(analyze_snapshot(snapshot([placed], [model])))["gfa_m2"] is None


def test_detailed_placement_and_frozen_recipe():
    measured = dict(width_m=18, depth_m=26, height_meters=19.6)
    assert checked_building(json.dumps(detailed), measured)["studio_design"] == detailed
    validate_studio_zone(
        "building",
        {"studio_design": detailed, "user_generated_source_id": "source"},
        [],
    )
    for changes in (
        dict(version=1),
        dict(balconyStyle="external"),
        dict(cladding=None),
        dict(eaves="unknown"),
    ):
        with pytest.raises(ValueError):
            checked_building(json.dumps({**detailed, **changes}), measured)


def test_juniper_court_enclosure_and_limits():
    from app.services.studio_design import GardenCourt, court_floor_area

    design = {
        **detailed,
        "form": "garden court",
        "width": 48,
        "depth": 34,
        "storeys": 6,
        "balconyStyle": "projecting",
    }
    meta = checked_building(json.dumps(design), dict(width_m=34, depth_m=48, height_meters=22.8))
    assert court_floor_area(GardenCourt.model_validate(meta["studio_design"])) == 4535.89
    for changes in (
        dict(width=25),
        dict(depth=17),
        dict(storeys=2),
        dict(balconyStyle="recessed"),
        dict(roof="gable"),
    ):
        with pytest.raises(ValueError):
            validate_studio_zone(
                "building",
                {
                    "user_generated_source_id": "local",
                    "studio_design": {**design, **changes},
                },
                [],
            )
