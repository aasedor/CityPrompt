"""The index is per project and append-only, with independent paired frames."""

from io import BytesIO
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

from fastapi import HTTPException
from fastapi.datastructures import UploadFile
from PIL import Image
import pytest

from app.api.v1 import views360 as views


def jpeg(size):
    stream = BytesIO()
    Image.new("RGB", size, "#257968").save(stream, "JPEG")
    return stream.getvalue()


@pytest.fixture
def package():
    images = [jpeg((400, 300))] + [jpeg((1536, 1536))] * 12 + [jpeg((1440, 1080))] * 48
    info = dict(
        version=1,
        longitude=-114,
        latitude=51,
        elevation=1032,
        altitude=120,
        span=400,
        bearing=315,
        style="documentary",
        design="2" * 64,
        attribution="Google Maps",
        sizes=list(map(len, images)),
    )
    return info, b"".join(images)


@pytest.fixture
def world(monkeypatch):
    project = SimpleNamespace(id=uuid4(), metadata_={"saved_renders": [{"id": "keep"}]})
    db = AsyncMock()
    db.execute.return_value = Mock(scalar_one_or_none=lambda: project)
    store = Mock()
    check = AsyncMock()
    monkeypatch.setattr(views, "store_frames", store)
    monkeypatch.setattr(views, "check_project_permission", check)
    return project, db, store, check


@pytest.mark.asyncio
async def test_append_reopen_and_idempotency(world, package):
    project, db, storage, permission = world
    info, data = package
    user = object()

    async def save(view_id):
        return await views.save_view(project.id, view_id, json.dumps(info), UploadFile(BytesIO(data)), user, db)

    first = uuid4()
    saved = await save(first)
    permission.assert_called_with(project.id, user, db, required="editor")
    assert saved["frames_url"].startswith(f"/api/v1/files/projects/{project.id}/views360/{first}/")
    assert saved["image_url"].endswith(".jpg")
    assert await save(first) == saved
    info["design"] = "4" * 64
    with pytest.raises(HTTPException) as conflict:
        await save(first)
    assert conflict.value.status_code == 409
    storage.assert_called_once()
    new = await save(uuid4())
    assert await views.list_views(project.id, user, db) == [new, saved]
    permission.assert_called_with(project.id, user, db)
    assert project.metadata_["saved_renders"] == [{"id": "keep"}]


@pytest.mark.asyncio
async def test_no_assets_for_forbidden_or_incomplete_request(world, package):
    project, db, storage, permission = world
    info, data = package
    permission.side_effect = HTTPException(403)
    with pytest.raises(HTTPException) as forbidden:
        await views.save_view(project.id, uuid4(), "{}", UploadFile(BytesIO(data)), object(), db)
    assert forbidden.value.status_code == 403
    permission.side_effect = None
    for invalid in [dict(info, altitude=-5), dict(info, sizes=info["sizes"][:-1]), dict(info, image_url="/file"), info]:
        with pytest.raises(HTTPException) as invalid_request:
            await views.save_view(
                project.id, uuid4(), json.dumps(invalid), UploadFile(BytesIO(data[:-1])), object(), db
            )
        assert invalid_request.value.status_code == 422
    storage.assert_not_called()
    assert views.INDEX not in project.metadata_


def test_rejects_incorrect_format_or_dimensions(package):
    info, data = package
    with pytest.raises(HTTPException):
        views.validate_frames(b"XX" + data[2:], info["sizes"])
    sizes = info["sizes"]
    wrong = jpeg((400, 301))
    with pytest.raises(HTTPException):
        views.validate_frames(wrong + data[sizes[0] :], [len(wrong), *sizes[1:]])


@pytest.mark.asyncio
async def test_delete_frees_a_slot_and_removes_only_its_own_frames(world, package, monkeypatch):
    project, db, _storage, permission = world
    info, data = package
    deleted = Mock()
    monkeypatch.setattr(views, "delete_frames", deleted)
    user = object()
    monkeypatch.setattr(views, "MAX_VIEWS", 2)
    kept = await views.save_view(project.id, uuid4(), json.dumps(info), UploadFile(BytesIO(data)), user, db)
    gone_id = uuid4()
    gone = await views.save_view(project.id, gone_id, json.dumps(info), UploadFile(BytesIO(data)), user, db)
    with pytest.raises(HTTPException) as full:
        await views.save_view(project.id, uuid4(), json.dumps(info), UploadFile(BytesIO(data)), user, db)
    assert full.value.status_code == 409

    await views.delete_view(project.id, gone_id, user, db)
    permission.assert_called_with(project.id, user, db, required="editor")
    assert project.metadata_[views.INDEX] == [kept]
    deleted.assert_called_once_with(gone["frames_url"].removeprefix("/api/v1/files/").removesuffix(".bin"))
    assert project.metadata_["saved_renders"] == [{"id": "keep"}]
    # Repeating the delete, or deleting an unknown view, changes nothing.
    await views.delete_view(project.id, gone_id, user, db)
    deleted.assert_called_once()
    await views.save_view(project.id, uuid4(), json.dumps(info), UploadFile(BytesIO(data)), user, db)
    assert len(project.metadata_[views.INDEX]) == 2


@pytest.mark.asyncio
async def test_delete_needs_editor_and_ignores_foreign_storage_paths(world, monkeypatch):
    project, db, _storage, permission = world
    deleted = Mock()
    monkeypatch.setattr(views, "delete_frames", deleted)
    view_id = uuid4()
    other = uuid4()
    project.metadata_[views.INDEX] = [
        {"id": str(view_id), "frames_url": f"/api/v1/files/projects/{other}/views360/{view_id}/abc.bin"}
    ]
    permission.side_effect = HTTPException(403)
    with pytest.raises(HTTPException) as forbidden:
        await views.delete_view(project.id, view_id, object(), db)
    assert forbidden.value.status_code == 403
    assert len(project.metadata_[views.INDEX]) == 1
    permission.side_effect = None
    await views.delete_view(project.id, view_id, object(), db)
    assert project.metadata_[views.INDEX] == []
    deleted.assert_not_called()
