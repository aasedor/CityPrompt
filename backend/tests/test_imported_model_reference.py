from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException, UploadFile
from PIL import Image

from app.api.v1 import model_library
from app.models.models import Building
from app.services import user_generated_models


def imported_model():
    return Building(
        id=uuid4(),
        project_id=uuid4(),
        name="Roof garden study",
        model_url="/api/v1/files/projects/p/models/a.glb",
        generation_engine="imported_glb",
        generation_status="completed",
        specifications={"imported_glb": {"width_m": 20, "depth_m": 15}},
    )


def mock_session(model):
    result = MagicMock()
    result.scalar_one_or_none.return_value = model
    return SimpleNamespace(execute=AsyncMock(return_value=result), add=MagicMock(), flush=AsyncMock())


def png_upload():
    file = BytesIO()
    Image.new("RGB", (32, 24), (31, 108, 71)).save(file, format="PNG")
    file.seek(0)
    return UploadFile(file, filename="roof-garden.png")


@pytest.mark.asyncio
async def test_owner_upload_supplies_the_picker_reference(monkeypatch):
    model = imported_model()
    owner = SimpleNamespace(id=uuid4())
    db = mock_session(model)
    upload = MagicMock()
    monkeypatch.setattr("app.tasks.processing._upload_to_storage", upload)

    await model_library.put_imported_model_reference(model.id, png_upload(), owner, db)

    assert owner.id in db.execute.call_args.args[0].compile().params.values()
    key, data, content_type = upload.call_args.args
    assert key.startswith(f"projects/{model.project_id}/thumbnails/{model.id}-")
    assert content_type == "image/png"
    with Image.open(BytesIO(data)) as stored:
        assert stored.size == (32, 24)
        assert stored.getpixel((0, 0)) == (31, 108, 71)
    assert model.preview_status == "completed"
    assert user_generated_models.generated_entry(model)["preview_url"] == f"/api/v1/files/{key}"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("model_exists", "payload", "status"),
    [(False, b"private", 404), (True, b"not a PNG", 422), (True, bytes(2 * 1024 * 1024 + 1), 413)],
    ids=["missing-or-private", "invalid-image", "oversize"],
)
async def test_rejected_reference_does_not_replace_an_existing_image(monkeypatch, model_exists, payload, status):
    model = imported_model()
    model.preview_url = "/previous.png"
    upload = MagicMock()
    monkeypatch.setattr("app.tasks.processing._upload_to_storage", upload)
    file = UploadFile(BytesIO(payload), filename="reference.png")

    with pytest.raises(HTTPException) as exc:
        await model_library.put_imported_model_reference(
            model.id, file, SimpleNamespace(id=uuid4()), mock_session(model if model_exists else None)
        )
    assert exc.value.status_code == status
    assert model.preview_url == "/previous.png"
    upload.assert_not_called()


@pytest.mark.asyncio
async def test_storage_failure_preserves_the_reference(monkeypatch):
    model = imported_model()
    model.preview_url = "/previous.png"
    monkeypatch.setattr("app.tasks.processing._upload_to_storage", MagicMock(side_effect=OSError))
    with pytest.raises(HTTPException) as exc:
        await model_library.put_imported_model_reference(
            model.id, png_upload(), SimpleNamespace(id=uuid4()), mock_session(model)
        )
    assert exc.value.status_code == 503
    assert model.preview_url == "/previous.png"


@pytest.mark.asyncio
async def test_place_imported_model_copies_its_reference_into_the_new_project(monkeypatch):
    model = imported_model()
    model.preview_url = f"/api/v1/files/projects/{model.project_id}/thumbnails/{model.id}-test.png"
    model.preview_status = "completed"
    zone = SimpleNamespace(zone_type="building", project_id=uuid4(), geometry="footprint", properties={})
    copy = MagicMock(side_effect=lambda url, key: f"/api/v1/files/{key}")
    monkeypatch.setattr(user_generated_models, "copy_generated_file", copy)

    placed = await user_generated_models.attach_generated_model(
        mock_session(model), zone, SimpleNamespace(id=uuid4()), str(model.id)
    )

    assert placed.preview_status == "completed"
    assert placed.preview_url == f"/api/v1/files/projects/{zone.project_id}/thumbnails/{placed.id}.png"
    assert copy.call_args.args[0] == model.preview_url
