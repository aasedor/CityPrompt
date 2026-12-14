"""Startup must fail closed without leaking secrets or changing account roles."""

import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services import readiness
from app.main import readiness_check
from scripts import ensure_admins


@pytest.mark.asyncio
async def test_readiness_reports_missing_dependencies_without_exception_secrets(monkeypatch):
    for name in ("database_ready", "redis_ready", "storage_ready", "images_ready", "documents_ready", "assets_ready"):
        monkeypatch.setattr(readiness, name, AsyncMock())
    monkeypatch.setattr(readiness, "database_ready", AsyncMock(side_effect=RuntimeError("secret-database-url")))
    response = await readiness_check()
    assert response.status_code == 503
    assert response.headers["cache-control"] == "no-store"
    report = json.loads(response.body)
    assert report["checks"]["database"] == "unavailable"
    assert "secret-database-url" not in response.body.decode()


@pytest.mark.asyncio
async def test_readiness_distinguishes_optional_checks_from_passed_checks(monkeypatch):
    for name in ("database_ready", "redis_ready", "storage_ready"):
        monkeypatch.setattr(readiness, name, AsyncMock())
    for name in ("images_ready", "documents_ready", "assets_ready"):
        monkeypatch.setattr(readiness, name, AsyncMock(return_value="not_enabled"))
    response = await readiness_check()
    assert response.status_code == 200
    assert json.loads(response.body)["checks"]["starter_assets"] == "not_enabled"


@pytest.mark.asyncio
async def test_schema_mismatch_is_not_ready(monkeypatch):
    session = AsyncMock()
    session.__aenter__.return_value = session
    rows = MagicMock()
    rows.scalars.return_value = ["old_schema"]
    session.execute.return_value = rows
    monkeypatch.setattr(readiness, "async_session_factory", lambda: session)
    with pytest.raises(RuntimeError, match="schema"):
        await readiness.database_ready()


@pytest.mark.asyncio
@pytest.mark.parametrize("classroom,queue", [(False, "celery"), (True, "classroom-documents")])
async def test_documents_require_the_queue_for_the_active_profile(monkeypatch, classroom, queue):
    from app.tasks.worker import celery_app

    monkeypatch.setattr(readiness, "get_settings", lambda: SimpleNamespace(classroom_release=classroom))
    inspector = MagicMock()
    monkeypatch.setattr(celery_app.control, "inspect", lambda **_: inspector)
    inspector.active_queues.return_value = {"unrelated": [{"name": "direct3d"}]}
    with pytest.raises(RuntimeError, match="reference worker"):
        await readiness.documents_ready()
    inspector.active_queues.return_value = {"documents": [{"name": queue}]}
    assert await readiness.documents_ready() is None


@pytest.mark.asyncio
@pytest.mark.parametrize("commit,expected", [("a" * 40, "a" * 40), ("", None), ("secret-value", None)])
async def test_health_identifies_release_without_echoing_arbitrary_environment(monkeypatch, commit, expected):
    from app import main
    from app.core.config import Settings

    settings = Settings(_env_file=None, render_git_commit=commit)
    monkeypatch.setattr(main, "settings", settings)
    report = await main.health_check()
    assert report == {"status": "healthy", "version": settings.app_version, "commit": expected}


@pytest.mark.asyncio
async def test_unreviewed_starter_receipt_cannot_qualify_classroom_release(monkeypatch, tmp_path):
    receipt = tmp_path / "receipt.json"
    receipt.write_text(
        json.dumps(
            {
                "command": "preflight",
                "errors": [],
                "dependencies": [],
                "runtime_reviews_required": True,
                "roster_sha256": "wrong",
            }
        )
    )
    monkeypatch.setattr(
        readiness,
        "get_settings",
        lambda: SimpleNamespace(
            classroom_release=True, direct_3d_jobs_enabled=True, classroom_asset_receipt=str(receipt)
        ),
    )
    with pytest.raises(RuntimeError, match="does not qualify"):
        await readiness.assets_ready()


@pytest.mark.asyncio
async def test_qualified_receipt_is_bound_to_the_reviewed_picker_and_live_api_streets(monkeypatch, tmp_path):
    frozen = json.loads(
        (Path(__file__).parents[2] / "seed/classroom-release/starter-v2.json").read_text(encoding="utf-8")
    )
    packaged = tmp_path / "classroomReleaseStarterV2.json"
    packaged.write_text(json.dumps(frozen), encoding="utf-8")
    monkeypatch.setattr(readiness, "PACKAGED_ROSTER", packaged, raising=False)
    native = [row for row in frozen["entries"] if row["representation"] == "native-modules"]
    runtime = [
        {key: row[key] for key in ("domain", "archetypeId", "variantId", "representation", "revision")}
        for row in native
    ]
    recipes = [
        dict(id=row["variantId"], sourceArchetypeId=row["archetypeId"], sourceRecipeSha256=row["revision"])
        for row in native
    ]
    monkeypatch.setattr(readiness, "native_street_roster", lambda: {"entries": runtime}, raising=False)
    monkeypatch.setattr(readiness, "load_native_street_rows", lambda: recipes, raising=False)
    receipt = {
        "schema": "cityprompt.classroom-preflight@2",
        "release": frozen["releaseId"],
        "command": "preflight",
        "errors": [],
        "runtime_reviews_required": True,
        "roster_sha256": hashlib.sha256((json.dumps(frozen, indent=2, ensure_ascii=False) + "\n").encode()).hexdigest(),
        "dependencies": [dict(row, status="verified") for row in frozen["dependencies"]],
        "picker_bindings": [
            {key: row[key] for key in ("domain", "archetypeId", "variantId", "placementId", "revision", "method")}
            for row in frozen["entries"]
        ],
        "api_native_recipes_sha256": hashlib.sha256(
            json.dumps(recipes, sort_keys=True, separators=(",", ":")).encode()
        ).hexdigest(),
    }
    path = tmp_path / "receipt.json"
    path.write_text(json.dumps(receipt), encoding="utf-8")
    monkeypatch.setattr(
        readiness,
        "get_settings",
        lambda: SimpleNamespace(classroom_release=True, direct_3d_jobs_enabled=True, classroom_asset_receipt=str(path)),
    )
    assert await readiness.assets_ready() is None

    for field, bad_value in (("revision", "replacement"), ("archetypeId", "another_street")):
        original = runtime[0][field]
        runtime[0][field] = bad_value
        with pytest.raises(RuntimeError, match="does not qualify"):
            await readiness.assets_ready()
        runtime[0][field] = original
    recipes[0]["placements"] = ["different even though the claimed revision is unchanged"]
    with pytest.raises(RuntimeError, match="does not qualify"):
        await readiness.assets_ready()
    recipes[0].pop("placements")
    for field in ("sha256", "status"):
        original = receipt["dependencies"][0][field]
        receipt["dependencies"][0][field] = "wrong"
        path.write_text(json.dumps(receipt), encoding="utf-8")
        with pytest.raises(RuntimeError, match="does not qualify"):
            await readiness.assets_ready()
        receipt["dependencies"][0][field] = original
    receipt["picker_bindings"].pop()
    path.write_text(json.dumps(receipt), encoding="utf-8")
    with pytest.raises(RuntimeError, match="does not qualify"):
        await readiness.assets_ready()


@pytest.mark.asyncio
async def test_no_default_admin_or_hardcoded_promotion(monkeypatch):
    monkeypatch.delenv("BOOTSTRAP_ADMIN_EMAIL", raising=False)
    monkeypatch.delenv("BOOTSTRAP_ADMIN_PASSWORD", raising=False)
    db = MagicMock()
    monkeypatch.setattr(ensure_admins, "async_session_factory", db)
    await ensure_admins.ensure_admins()
    db.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["editor", "viewer", "admin", "cofounder"])
async def test_bootstrap_never_promotes_or_changes_existing_account(monkeypatch, role):
    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAIL", "bootstrap@test.invalid")
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "only-a-test-password")
    user = SimpleNamespace(role=role, hashed_password="original-hash")
    db = AsyncMock()
    db.__aenter__.return_value = db
    db.scalar.return_value = user
    monkeypatch.setattr(ensure_admins, "async_session_factory", lambda: db)
    if role in {"editor", "viewer"}:
        with pytest.raises(RuntimeError, match="non-administrator"):
            await ensure_admins.ensure_admins()
    else:
        await ensure_admins.ensure_admins()
    assert user.role == role and user.hashed_password == "original-hash"
    db.commit.assert_not_awaited()


def test_bootstrap_rejects_partial_or_default_password(monkeypatch):
    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAIL", "bootstrap@test.invalid")
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "admin123!")
    with pytest.raises(ValueError, match="at least 16"):
        ensure_admins.bootstrap_credentials()
