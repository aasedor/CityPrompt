"""Whole-project versions: snapshot contents, restore, copy and permissions.

Uses an in-memory session that evaluates the simple equality/inequality
filters these endpoints issue, so restore and copy run end to end without
PostgreSQL. Geometry round-trips through the real zone snapshot helpers.
"""

import operator
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI, HTTPException
from geoalchemy2.elements import WKTElement
from httpx import ASGITransport, AsyncClient
from sqlalchemy.sql.elements import BinaryExpression, BindParameter, BooleanClauseList

from app.api.v1 import project_versions as api
from app.api.v1 import site_zones
from app.core import database
from app.core.security import create_access_token
from app.models.models import Building, Project, SiteZone
from app.models.project_versions import ProjectVersion
from app.models.reference_layers import ReferenceLayer
from app.services import project_versions as service

OPS = {operator.eq: operator.eq, operator.ne: operator.ne}


class Result:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self):
        return self

    def all(self):
        return list(self.rows)

    def scalar_one_or_none(self):
        return self.rows[0] if self.rows else None

    def scalar_one(self):
        return self.rows[0]


class MemoryDB:
    def __init__(self):
        self.rows = {Project: [], SiteZone: [], ReferenceLayer: [], ProjectVersion: [], Building: []}

    def _criteria(self, clause):
        if clause is None:
            return []
        if isinstance(clause, BooleanClauseList):
            return [c for part in clause.clauses for c in self._criteria(part)]
        return [clause]

    def _matches(self, row, clause):
        if isinstance(clause, BinaryExpression) and clause.operator in OPS:
            value = (
                clause.right.value if isinstance(clause.right, BindParameter) else getattr(clause.right, "value", None)
            )
            return OPS[clause.operator](getattr(row, clause.left.key), value)
        if isinstance(clause, BinaryExpression) and getattr(clause.operator, "__name__", "") == "in_op":
            return getattr(row, clause.left.key) in (clause.right.value or [])
        return True  # ordering, locking and other clauses don't filter

    async def execute(self, statement):
        entity = statement.column_descriptions[0]["entity"]
        rows = [
            row
            for row in self.rows.get(entity, [])
            if all(self._matches(row, c) for c in self._criteria(statement.whereclause))
        ]
        if len(statement.column_descriptions) > 1:
            return Result([tuple(getattr(row, d["name"]) for d in statement.column_descriptions) for row in rows])
        if entity is Project and statement.column_descriptions[0]["name"] == "scene_details_revision":
            return Result([((row.metadata_ or {}).get("scene_details") or {}).get("revision") for row in rows])
        if (
            statement.column_descriptions[0]["name"] == "id"
            and statement.column_descriptions[0].get("expr") is not None
            and entity is not None
            and statement.column_descriptions[0]["type"].__class__.__name__ == "UUID"
        ):
            rows = [row.id for row in rows]
        return Result(rows)

    def add(self, row):
        if getattr(row, "created_at", None) is None:
            row.created_at = datetime.now(timezone.utc)
        if isinstance(row, SiteZone) and getattr(row, "updated_at", None) is None:
            row.updated_at = row.created_at
        self.rows[type(row)].append(row)

    async def delete(self, row):
        self.rows[type(row)].remove(row)

    async def flush(self):
        pass

    async def commit(self):
        pass

    async def refresh(self, row):
        pass


def square(lng, lat, d=0.001):
    return [[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d]]


def make_zone(project_id, zone_type="building", lng=-114.07, active=False, props=None, name=None):
    coords = square(lng, 50.95)
    ring = ", ".join(f"{x} {y}" for x, y in coords + [coords[0]])
    return SiteZone(
        id=uuid.uuid4(),
        project_id=project_id,
        name=name,
        zone_type=zone_type,
        geometry=WKTElement(f"POLYGON(({ring}))", srid=4326),
        color="#888888",
        properties=props or {},
        is_active_boundary=active,
        sort_order=0,
        building_id=None,
        building_ids=None,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )


class User:
    def __init__(self, name="Ana"):
        self.id = uuid.uuid4()
        self.full_name = name
        self.email = f"{name.lower()}@test.local"


@pytest.fixture
def world(monkeypatch):
    db = MemoryDB()
    owner = User("Owner")
    project = Project(
        id=uuid.uuid4(),
        name="Group 3",
        owner_id=owner.id,
        status="draft",
        metadata_={
            "address": "Anderson",
            "saved_renders": ["r1"],
            "scene_details": {"version": 1, "revision": 4, "benches": [{"id": "b1"}]},
            "street_designs": {"d1": {"id": "d1"}},
        },
    )
    db.rows[Project].append(project)
    boundary = make_zone(project.id, "site_boundary", active=True, name="Site")
    building = make_zone(project.id, "building", lng=-114.069, name="Tower")
    db.rows[SiteZone] += [boundary, building]
    db.rows[ReferenceLayer].append(
        ReferenceLayer(
            id=uuid.uuid4(),
            project_id=project.id,
            name="Proposed land use",
            source_filename="study.geojson",
            source_crs="EPSG:4326",
            source_url=None,
            description=None,
            kind="zoning",
            feature_collection={"type": "FeatureCollection", "features": []},
            feature_count=0,
            storage_bytes=10,
            bounds=[0, 0, 0, 0],
            warnings=[],
            content_hash="h1",
            color="#7c3aed",
            opacity=0.8,
        )
    )
    db.rows[ReferenceLayer].append(
        ReferenceLayer(
            id=uuid.uuid4(),
            project_id=project.id,
            name="Imported parcels",
            source_filename="parcels.zip",
            source_crs="EPSG:3776",
            source_url=None,
            description=None,
            kind="reference",
            feature_collection={"type": "FeatureCollection", "features": []},
            feature_count=0,
            storage_bytes=10,
            bounds=[0, 0, 0, 0],
            warnings=[],
            content_hash="h2",
            color="#7c3aed",
            opacity=0.8,
        )
    )
    roles = {}

    async def permission(project_id, user, _db, required="viewer"):
        role = roles.get(user.id, "owner" if user.id == owner.id else None)
        if role is None or (required == "editor" and role == "viewer"):
            raise HTTPException(status_code=403, detail="Not allowed")
        return role

    async def no_lock(*_args, **_kwargs):
        return None

    invalidated = []

    async def invalidate(_db, _project_id, *, changed_zone_id, reason, boundary=None):
        invalidated.append(changed_zone_id)

    monkeypatch.setattr(api, "check_project_permission", permission)
    monkeypatch.setattr(api, "lock_residual_landscape_project", no_lock)
    monkeypatch.setattr(site_zones, "lock_residual_landscape_project", no_lock)
    monkeypatch.setattr(api, "_invalidate_residual_landscape", invalidate)
    monkeypatch.setattr(site_zones, "_invalidate_residual_landscape", invalidate)
    return {
        "db": db,
        "project": project,
        "owner": owner,
        "roles": roles,
        "boundary": boundary,
        "building": building,
        "invalidated": invalidated,
    }


def test_snapshot_keeps_design_only():
    snapshot = service.build_snapshot(
        [{"id": "z"}],
        {"scene_details": {"revision": 2}, "street_designs": {}, "saved_renders": ["x"], "address": "A"},
        [
            type("L", (), {"kind": "reference"})(),
            type("L", (), {**{f: f for f in service.REFERENCE_LAYER_FIELDS}, "kind": "zoning"})(),
        ],
    )
    assert set(snapshot["metadata"]) == {"scene_details", "street_designs"}
    assert len(snapshot["reference_layers"]) == 1


def test_restored_metadata_keeps_renders_and_bumps_detail_revision():
    merged = service.restored_metadata(
        {"saved_renders": ["r"], "scene_details": {"revision": 9}, "street_designs": {"new": {}}},
        {"scene_details": {"version": 1, "revision": 3, "benches": []}},
    )
    assert merged["saved_renders"] == ["r"]
    assert merged["scene_details"]["revision"] == 10
    assert "street_designs" not in merged


def test_active_boundary_restores_last():
    order = service.restore_order(
        [{"zone_type": "site_boundary", "is_active_boundary": True}, {"zone_type": "building"}]
    )
    assert order[-1]["zone_type"] == "site_boundary"


async def test_save_change_and_restore_round_trip(world):
    db, project, owner = world["db"], world["project"], world["owner"]
    saved = await api.create_version(project.id, api.VersionCreate(name="  Before   big change  "), owner, db)
    assert saved["name"] == "Before big change"
    assert saved["zone_count"] == 2

    # A teammate deletes the building, adds a park, renames the boundary and removes the study.
    await db.delete(world["building"])
    db.rows[SiteZone].append(make_zone(project.id, "green_space", lng=-114.068, name="Park"))
    world["boundary"].name = "Renamed"
    await db.delete(next(layer for layer in db.rows[ReferenceLayer] if layer.kind == "zoning"))
    project.metadata_ = {
        **project.metadata_,
        "scene_details": {"version": 1, "revision": 7, "benches": []},
        "saved_renders": ["r1", "r2"],
    }

    result = await api.restore_version(project.id, uuid.UUID(saved["id"]), owner, db)
    zones = {zone.name: zone for zone in db.rows[SiteZone]}
    assert set(zones) == {"Site", "Tower"}
    assert zones["Site"].is_active_boundary is True
    assert str(zones["Tower"].id) == str(world["building"].id)
    assert [layer.name for layer in db.rows[ReferenceLayer] if layer.kind == "zoning"] == ["Proposed land use"]
    assert [layer.name for layer in db.rows[ReferenceLayer] if layer.kind == "reference"] == ["Imported parcels"]
    assert project.metadata_["scene_details"]["benches"] == [{"id": "b1"}]
    assert project.metadata_["scene_details"]["revision"] == 8
    assert project.metadata_["saved_renders"] == ["r1", "r2"]
    assert result["backup"]["kind"] == "auto"
    assert world["invalidated"], "removed zones must invalidate Community 3D landscaping"

    # The restore itself can be undone from its automatic backup.
    await api.restore_version(project.id, uuid.UUID(result["backup"]["id"]), owner, db)
    assert {zone.name for zone in db.rows[SiteZone]} == {"Renamed", "Park"}


async def test_permissions(world):
    db, project, owner = world["db"], world["project"], world["owner"]
    viewer, editor = User("Viewer"), User("Editor")
    world["roles"].update({viewer.id: "viewer", editor.id: "editor"})
    with pytest.raises(HTTPException) as denied:
        await api.create_version(project.id, api.VersionCreate(name="x"), viewer, db)
    assert denied.value.status_code == 403
    version = await api.create_version(project.id, api.VersionCreate(name="Editor save"), editor, db)
    listing = await api.list_versions(project.id, viewer, db)
    assert [v["name"] for v in listing["versions"]] == ["Editor save"]
    assert listing["can_edit"] is False and listing["can_delete"] is False
    with pytest.raises(HTTPException) as editor_delete:
        await api.delete_version(project.id, uuid.UUID(version["id"]), editor, db)
    assert editor_delete.value.status_code == 403
    await api.delete_version(project.id, uuid.UUID(version["id"]), owner, db)
    assert db.rows[ProjectVersion] == []


async def test_save_as_copy_is_independent(world):
    db, project = world["db"], world["project"]
    editor = User("Editor")
    world["roles"][editor.id] = "editor"
    result = await api.copy_project(project.id, api.ProjectCopyCreate(), editor, db)
    copy = next(p for p in db.rows[Project] if str(p.id) == result["id"])
    assert copy.name == "Copy of Group 3"
    assert copy.owner_id == editor.id
    assert "saved_renders" not in copy.metadata_
    copied = [zone for zone in db.rows[SiteZone] if zone.project_id == copy.id]
    assert {zone.name for zone in copied} == {"Site", "Tower"}
    assert not {zone.id for zone in copied} & {world["boundary"].id, world["building"].id}
    assert [layer.name for layer in db.rows[ReferenceLayer] if layer.project_id == copy.id] == ["Proposed land use"]


async def test_activity_lists_saved_drawings_without_geometry(world):
    db, project = world["db"], world["project"]
    viewer = User("Viewer")
    world["roles"][viewer.id] = "viewer"
    activity = await api.project_activity(project.id, viewer, db)
    assert {item["id"] for item in activity["zones"]} == {str(world["boundary"].id), str(world["building"].id)}
    assert all(set(item) == {"id", "updated_at"} for item in activity["zones"])
    assert activity["details_revision"] == project.metadata_["scene_details"]["revision"]
    project.metadata_ = {**project.metadata_, "scene_details": {"revision": 5, "benches": []}}
    updated = await api.project_activity(project.id, viewer, db)
    assert updated["zones"] == activity["zones"]
    assert updated["details_revision"] == 5
    outsider = User("Outsider")
    with pytest.raises(HTTPException):
        await api.project_activity(project.id, outsider, db)


async def test_full_history_drops_oldest_automatic_backup_but_keeps_named_versions(world, monkeypatch):
    db, project, owner = world["db"], world["project"], world["owner"]
    monkeypatch.setattr(api, "MAX_VERSIONS_PER_PROJECT", 3)
    named = await api.create_version(project.id, api.VersionCreate(name="Keep me"), owner, db)
    first_auto = await api.create_version(project.id, api.VersionCreate(name="Auto 1", kind="auto"), owner, db)
    await api.create_version(project.id, api.VersionCreate(name="Auto 2", kind="auto"), owner, db)
    await api.create_version(project.id, api.VersionCreate(name="Auto 3", kind="auto"), owner, db)
    names = [row.name for row in db.rows[ProjectVersion]]
    assert "Keep me" in names and "Auto 1" not in names and len(names) == 3
    assert first_auto["id"] not in {str(row.id) for row in db.rows[ProjectVersion]}
    # Restoring still works at the cap: its automatic backup replaces the oldest one.
    await api.restore_version(project.id, uuid.UUID(named["id"]), owner, db)
    assert len(db.rows[ProjectVersion]) == 3
    # Only named versions left: a new named save is refused rather than deleting one.
    for row in [row for row in db.rows[ProjectVersion] if row.kind == "auto"]:
        row.kind = "manual"
    with pytest.raises(HTTPException) as full:
        await api.create_version(project.id, api.VersionCreate(name="One more"), owner, db)
    assert full.value.status_code == 409


async def test_restoring_the_oldest_automatic_backup_at_the_cap_keeps_it(world, monkeypatch):
    db, project, owner = world["db"], world["project"], world["owner"]
    monkeypatch.setattr(api, "MAX_VERSIONS_PER_PROJECT", 2)
    oldest = await api.create_version(project.id, api.VersionCreate(name="Auto 1", kind="auto"), owner, db)
    await api.create_version(project.id, api.VersionCreate(name="Auto 2", kind="auto"), owner, db)
    result = await api.restore_version(project.id, uuid.UUID(oldest["id"]), owner, db)
    remaining = {str(row.id) for row in db.rows[ProjectVersion]}
    assert oldest["id"] in remaining and result["backup"]["id"] in remaining


@pytest.mark.parametrize("operation", ["backup", "restore"])
@pytest.mark.parametrize("commit_fails", [False, True])
async def test_version_receipt_waits_for_the_database(world, monkeypatch, operation, commit_fails):
    db, project, owner = world["db"], world["project"], world["owner"]
    saved = await api.create_version(project.id, api.VersionCreate(name="Before deletion"), owner, db)
    await db.delete(world["building"])
    owner.is_active = True
    db.rows[api.User] = [owner]
    events = []
    committed = {}
    visible_at_start = {}

    @asynccontextmanager
    async def session_factory():
        events.append("open")
        yield db

    async def commit():
        events.append("commit")
        if commit_fails:
            raise RuntimeError("Simulated commit failure")
        committed.update({str(row.id): row.zone_count for row in db.rows[ProjectVersion]})

    monkeypatch.setattr(database, "async_session_factory", session_factory)
    monkeypatch.setattr(db, "commit", commit, raising=False)
    monkeypatch.setattr(db, "rollback", AsyncMock(side_effect=lambda: events.append("rollback")), raising=False)
    monkeypatch.setattr(db, "close", AsyncMock(), raising=False)

    app = FastAPI()
    app.include_router(api.router)

    async def observe_response(scope, receive, send):
        async def record(message):
            if message["type"] == "http.response.start":
                events.append(message["status"])
                visible_at_start.update(committed)
            await send(message)

        await app(scope, receive, record)

    transport = ASGITransport(app=observe_response, raise_app_exceptions=False)
    headers = {"Authorization": f"Bearer {create_access_token(str(owner.id))}"}
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        url = f"/{project.id}/versions"
        if operation == "restore":
            response = await client.post(f"{url}/{saved['id']}/restore", headers=headers)
        else:
            response = await client.post(url, headers=headers, json={"kind": "auto", "name": "Before cleanup"})

    assert events.count("open") == 1  # Authentication and the write used the same session.
    if commit_fails:
        assert response.status_code == 500
        assert events.index("rollback") < events.index(500)
        assert visible_at_start == {}
    else:
        assert response.status_code == (200 if operation == "restore" else 201)
        assert events.index("commit") < events.index(response.status_code)
        result = response.json()
        if operation == "restore":
            assert result["zone_count"] == 2
            result = result["backup"]
        assert visible_at_start[result["id"]] == result["zone_count"] == 1
