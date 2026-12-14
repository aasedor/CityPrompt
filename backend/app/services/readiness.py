"""Operational readiness distinct from process liveness; no paid provider calls."""

import asyncio
import hashlib
import json
from pathlib import Path

import redis.asyncio as redis
from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import async_session_factory
from app.services.classroom_acceptance import RECEIPT_SCHEMA, api_native_evidence, picker_binding_errors
from app.services.native_street_registry import load_native_street_rows, native_street_roster
from app.services.render_attempt_storage import _client
from scripts.prepare_database import expected_schema_heads


PACKAGED_ROSTER = Path(__file__).parents[1] / "data/classroomReleaseStarterV2.json"


def maintenance_key():
    settings = get_settings()
    scope = hashlib.sha256(f"{settings.database_url}|{settings.s3_bucket_name}".encode()).hexdigest()[:20]
    return f"cityprompt:direct3d:maintenance:{scope}"


async def database_ready():
    async with async_session_factory() as db:
        versions = set((await db.execute(text("SELECT version_num FROM alembic_version"))).scalars())
        if versions != expected_schema_heads():
            raise RuntimeError("schema")
        await db.execute(text("SELECT student_refunded_at FROM render_audit_logs LIMIT 0"))
        await db.execute(text("SELECT id FROM render_attempts LIMIT 0"))


async def redis_ready():
    async with redis.from_url(get_settings().redis_url, socket_connect_timeout=2, socket_timeout=2) as client:
        await client.ping()


async def storage_ready():
    def check():
        client, bucket = _client(timeout_seconds=2, retries=0)
        client.head_bucket(Bucket=bucket)

    await asyncio.to_thread(check)


async def images_ready():
    from app.tasks.worker import celery_app

    settings = get_settings()
    if not settings.direct_3d_jobs_enabled or not settings.direct_3d_images_enabled:
        return "not_enabled"
    async with redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2) as client:
        if not await client.exists(maintenance_key()):
            raise RuntimeError("maintenance")
    queues = await asyncio.to_thread(lambda: celery_app.control.inspect(timeout=1).active_queues())
    if not any(queue.get("name") == "direct3d" for worker in (queues or {}).values() for queue in worker):
        raise RuntimeError("worker")


async def documents_ready():
    from app.tasks.worker import celery_app

    required_queue = "classroom-documents" if get_settings().classroom_release else "celery"
    queues = await asyncio.to_thread(lambda: celery_app.control.inspect(timeout=1).active_queues())
    if not any(queue.get("name") == required_queue for worker in (queues or {}).values() for queue in worker):
        raise RuntimeError("reference worker")


async def assets_ready():
    settings = get_settings()
    if not settings.classroom_release:
        return "not_enabled"
    if not settings.direct_3d_jobs_enabled:
        raise RuntimeError("Classroom release requires durable image attempts")
    roster = json.loads(PACKAGED_ROSTER.read_text(encoding="utf-8"))
    receipt = json.loads(Path(settings.classroom_asset_receipt).read_text(encoding="utf-8"))
    if not isinstance(roster.get("dependencies"), list):
        raise RuntimeError("Starter asset/review receipt does not qualify this release")
    roster_hash = hashlib.sha256((json.dumps(roster, indent=2, ensure_ascii=False) + "\n").encode()).hexdigest()
    expected = {row["id"]: (row["bytes"], row["sha256"]) for row in roster["dependencies"]}
    recorded = receipt.get("dependencies", [])
    verified = {row["id"]: (row.get("bytes"), row.get("sha256")) for row in recorded if row.get("status") == "verified"}
    if (
        receipt.get("schema") != RECEIPT_SCHEMA
        or receipt.get("release") != roster["releaseId"]
        or receipt.get("command") != "preflight"
        or receipt.get("errors") != []
        or receipt.get("roster_sha256") != roster_hash
        or receipt.get("runtime_reviews_required") is not True
        or len(recorded) != len(expected)
        or expected != verified
        or picker_binding_errors(roster, receipt.get("picker_bindings", []))
        or any(row["review"]["runtime"] != "passed" for row in roster["entries"])
    ):
        raise RuntimeError("Starter asset/review receipt does not qualify this release")
    errors, digest = api_native_evidence(roster, native_street_roster()["entries"], load_native_street_rows())
    if errors or receipt.get("api_native_recipes_sha256") != digest:
        raise RuntimeError("Starter asset/review receipt does not qualify this release")


async def readiness():
    probes = {
        "database": database_ready,
        "redis": redis_ready,
        "storage": storage_ready,
        "image_worker": images_ready,
        "reference_worker": documents_ready,
        "starter_assets": assets_ready,
    }

    async def probe(name, check):
        try:
            result = await asyncio.wait_for(check(), timeout=4)
            return name, "not_enabled" if result == "not_enabled" else "ready"
        except Exception:
            # Public readiness never returns DSNs, provider keys or exception text.
            return name, "unavailable"

    checks = dict(await asyncio.gather(*(probe(name, check) for name, check in probes.items())))
    return {
        "status": "ready" if all(value in {"ready", "not_enabled"} for value in checks.values()) else "unavailable",
        "classroom_release": get_settings().classroom_release,
        "checks": checks,
    }
