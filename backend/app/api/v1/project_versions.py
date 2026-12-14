"""Whole-project versions and save-as-copy for group projects.

- Viewers can list versions.
- Editors can save a version, restore one (the current state is saved first as
  an automatic version, so a restore can itself be undone) and save a copy.
- Only the owner can delete a version.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.site_zones import (
    _invalidate_residual_landscape,
    _restore_zone_snapshot,
    _snapshot_from_zone,
)
from app.core.database import get_db
from app.core.security import check_project_permission, require_auth
from app.models.models import Project, SiteZone, User
from app.models.project_versions import ProjectVersion
from app.models.reference_layers import ReferenceLayer
from app.services.project_versions import (
    VERSIONED_REFERENCE_KINDS,
    build_snapshot,
    clean_name,
    clean_note,
    copied_zone_snapshots,
    restore_order,
    restored_metadata,
    validate_snapshot,
    version_summary,
    zones_to_remove,
)
from app.services.residual_landscape import lock_residual_landscape_project

router = APIRouter()
MAX_VERSIONS_PER_PROJECT = 200


class VersionCreate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=2000)
    kind: str = Field(default="manual", pattern="^(manual|auto)$")


class ProjectCopyCreate(BaseModel):
    name: str | None = Field(default=None, max_length=255)


def _user_name(user: User) -> str:
    return getattr(user, "full_name", None) or getattr(user, "email", None) or "Unknown"


async def _load_project(db: AsyncSession, project_id: uuid.UUID, *, lock: bool = False) -> Project:
    query = select(Project).where(Project.id == project_id)
    if lock:
        query = query.with_for_update()
    project = (await db.execute(query)).scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


async def _current_snapshot(db: AsyncSession, project: Project) -> dict:
    zones = (
        (await db.execute(select(SiteZone).where(SiteZone.project_id == project.id).order_by(SiteZone.sort_order)))
        .scalars()
        .all()
    )
    layers = (await db.execute(select(ReferenceLayer).where(ReferenceLayer.project_id == project.id))).scalars().all()
    return build_snapshot([_snapshot_from_zone(zone) for zone in zones], project.metadata_, list(layers))


async def _save_version(
    db: AsyncSession,
    project: Project,
    user: User,
    *,
    name: str,
    note: str | None,
    kind: str,
    keep: ProjectVersion | None = None,
) -> ProjectVersion:
    existing = (
        (
            await db.execute(
                select(ProjectVersion)
                .where(ProjectVersion.project_id == project.id)
                .order_by(ProjectVersion.created_at)
            )
        )
        .scalars()
        .all()
    )
    if len(existing) >= MAX_VERSIONS_PER_PROJECT:
        # Automatic backups make room for new saves, oldest first, so a full
        # history never blocks a restore or a safety backup. Named versions
        # are only removed by the owner.
        automatic = sorted(
            (row for row in existing if row.kind == "auto" and row is not keep), key=lambda row: row.created_at
        )
        surplus = len(existing) - MAX_VERSIONS_PER_PROJECT + 1
        if len(automatic) < surplus:
            raise HTTPException(
                status_code=409,
                detail="This project has the maximum number of named versions. Ask the owner to delete old ones.",
            )
        for row in automatic[:surplus]:
            await db.delete(row)
    snapshot = await _current_snapshot(db, project)
    version = ProjectVersion(
        id=uuid.uuid4(),
        project_id=project.id,
        name=name,
        note=note,
        kind=kind,
        created_by=getattr(user, "id", None),
        created_by_name=_user_name(user),
        zone_count=len(snapshot["zones"]),
        snapshot=snapshot,
    )
    db.add(version)
    await db.flush()
    await db.refresh(version)
    return version


@router.get("/{project_id}/versions")
async def list_versions(project_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)):
    permission = await check_project_permission(project_id, user, db, required="viewer")
    rows = (
        (
            await db.execute(
                select(ProjectVersion)
                .where(ProjectVersion.project_id == project_id)
                .order_by(desc(ProjectVersion.created_at))
            )
        )
        .scalars()
        .all()
    )
    return {
        "versions": [version_summary(row) for row in rows],
        "can_edit": permission in {"owner", "editor"},
        "can_delete": permission == "owner",
    }


@router.get("/{project_id}/activity")
async def project_activity(
    project_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)
):
    """Lightweight change signal for saved drawings and scene detail edits.

    The studio polls this so a student sees when a teammate has changed the
    shared project and can reload before overwriting their work.
    """
    await check_project_permission(project_id, user, db, required="viewer")
    rows = (await db.execute(select(SiteZone.id, SiteZone.updated_at).where(SiteZone.project_id == project_id))).all()
    detail_revision = Project.metadata_["scene_details"]["revision"].as_integer().label("scene_details_revision")
    revision = (await db.execute(select(detail_revision).where(Project.id == project_id))).scalar_one_or_none()
    return {
        "zones": [
            {"id": str(zone_id), "updated_at": updated_at.isoformat() if updated_at else None}
            for zone_id, updated_at in rows
        ],
        "details_revision": revision or 0,
    }


@router.post("/{project_id}/versions", status_code=status.HTTP_201_CREATED)
async def create_version(
    project_id: uuid.UUID, body: VersionCreate, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)
):
    await check_project_permission(project_id, user, db, required="editor")
    project = await _load_project(db, project_id)
    fallback = "Automatic backup" if body.kind == "auto" else "Saved version"
    version = await _save_version(
        db, project, user, name=clean_name(body.name, fallback), note=clean_note(body.note), kind=body.kind
    )
    receipt = version_summary(version)
    # A cleanup may start as soon as this backup is acknowledged.
    await db.commit()
    return receipt


@router.post("/{project_id}/versions/{version_id}/restore")
async def restore_version(
    project_id: uuid.UUID, version_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)
):
    await check_project_permission(project_id, user, db, required="editor")
    project = await _load_project(db, project_id, lock=True)
    await lock_residual_landscape_project(db, project_id)
    version = (
        await db.execute(
            select(ProjectVersion).where(ProjectVersion.id == version_id, ProjectVersion.project_id == project_id)
        )
    ).scalar_one_or_none()
    if version is None:
        raise HTTPException(status_code=404, detail="Version not found")
    try:
        snapshot = validate_snapshot(version.snapshot)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    backup = await _save_version(
        db,
        project,
        user,
        name=clean_name(f"Before restoring “{version.name}” · {_user_name(user)}", "Before restore"),
        note=None,
        kind="auto",
        keep=version,
    )

    current = (await db.execute(select(SiteZone).where(SiteZone.project_id == project_id))).scalars().all()
    remove = set(zones_to_remove([str(zone.id) for zone in current], snapshot["zones"]))
    for zone in current:
        if str(zone.id) in remove:
            if zone.zone_type != "site_boundary":
                await _invalidate_residual_landscape(
                    db,
                    project_id,
                    changed_zone_id=zone.id,
                    reason="Project version restored; rebuild Community 3D landscaping.",
                )
            await db.delete(zone)
    await db.flush()
    # Zones present in both are updated in place; the active boundary goes last.
    for zone_snapshot in restore_order(snapshot["zones"]):
        await _restore_zone_snapshot(db, zone_snapshot, project_id=project_id)

    project.metadata_ = restored_metadata(project.metadata_, snapshot["metadata"])

    layers = (await db.execute(select(ReferenceLayer).where(ReferenceLayer.project_id == project_id))).scalars().all()
    for layer in layers:
        if layer.kind in VERSIONED_REFERENCE_KINDS:
            await db.delete(layer)
    await db.flush()
    for record in snapshot.get("reference_layers", []):
        db.add(ReferenceLayer(id=uuid.uuid4(), project_id=project_id, created_by=getattr(user, "id", None), **record))
    receipt = {
        "restored": version_summary(version),
        "backup": version_summary(backup),
        "zone_count": len(snapshot["zones"]),
    }
    # Publish the restored project and its automatic backup together before the client's refetch.
    await db.commit()
    return receipt


@router.delete("/{project_id}/versions/{version_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_version(
    project_id: uuid.UUID, version_id: uuid.UUID, user: User = Depends(require_auth), db: AsyncSession = Depends(get_db)
):
    permission = await check_project_permission(project_id, user, db, required="viewer")
    if permission != "owner":
        raise HTTPException(status_code=403, detail="Only the project owner can delete versions")
    version = (
        await db.execute(
            select(ProjectVersion).where(ProjectVersion.id == version_id, ProjectVersion.project_id == project_id)
        )
    ).scalar_one_or_none()
    if version is None:
        raise HTTPException(status_code=404, detail="Version not found")
    await db.delete(version)


@router.post("/{project_id}/copy", status_code=status.HTTP_201_CREATED)
async def copy_project(
    project_id: uuid.UUID,
    body: ProjectCopyCreate,
    user: User = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Save as copy: an independent project owned by the requester, without shares."""
    await check_project_permission(project_id, user, db, required="editor")
    source = await _load_project(db, project_id)
    snapshot = await _current_snapshot(db, source)
    copy = Project(
        id=uuid.uuid4(),
        name=clean_name(body.name, f"Copy of {source.name}")[:255],
        description=source.description,
        location=source.location,
        site_boundary=source.site_boundary,
        status="draft",
        metadata_=restored_metadata(
            {k: v for k, v in (source.metadata_ or {}).items() if k == "address"}, snapshot["metadata"]
        ),
        construction_phases=source.construction_phases,
        default_style=source.default_style,
        owner_id=user.id,
    )
    db.add(copy)
    await db.flush()
    for zone_snapshot in restore_order(copied_zone_snapshots(snapshot["zones"], uuid.uuid4)):
        await _restore_zone_snapshot(db, zone_snapshot, project_id=copy.id)
    for record in snapshot["reference_layers"]:
        db.add(ReferenceLayer(id=uuid.uuid4(), project_id=copy.id, created_by=user.id, **record))
    await db.flush()
    return {"id": str(copy.id), "name": copy.name, "zone_count": len(snapshot["zones"])}
