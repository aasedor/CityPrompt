#!/usr/bin/env python3
"""Synchronize the finite classroom roster and verify its exact asset bytes.

No generation, downloads, database writes or activation. A successful metadata
check does not imply that assets are hydrated or that runtime reviews passed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.app.services.classroom_acceptance import (
    NATIVE_FIELDS, RECEIPT_SCHEMA, api_native_evidence, binding_errors, picker_binding_errors,
)
from backend.app.services.native_street_registry import load_native_street_rows

SOURCE = Path("seed/classroom-release/starter-v2.json")
PACKAGED_ROSTER = Path("backend/app/data/classroomReleaseStarterV2.json")
COMPANIONS = ((Path("frontend/src/data/nativeStreetPilots.json"), Path("backend/app/data/nativeStreetPilots.json")),)
SHA = re.compile(r"[0-9a-f]{64}")
LFS = b"version https://git-lfs.github.com/spec/v1"


def safe_path(value: object) -> bool:
    return isinstance(value, str) and bool(value) and "\\" not in value and ":" not in value and not PurePosixPath(value).is_absolute() and ".." not in PurePosixPath(value).parts


def validate(manifest: dict) -> list[str]:
    errors: list[str] = []
    if manifest.get("schema") != "cityprompt.classroom-starter@1":
        errors.append("Unsupported classroom manifest schema")
    entries, dependencies = manifest.get("entries", []), manifest.get("dependencies", [])
    if Counter(row.get("domain") for row in entries) != {"building": 3, "street": 3, "park": 3}:
        errors.append("The first release requires exactly three buildings, streets and parks")
    ids = [row.get("variantId") for row in entries]
    if len(set(ids)) != len(ids) or not all(ids):
        errors.append("Duplicate or empty variant identity")
    dep_ids = [row.get("id") for row in dependencies]
    if len(set(dep_ids)) != len(dep_ids) or not all(dep_ids):
        errors.append("Duplicate or empty dependency identity")
    used = set()
    for row in entries:
        if manifest.get("releaseId") == "classroom-starter-v2" and not row.get("method"):
            errors.append(f"{row.get('variantId')}: missing method")
        for key in ("archetypeId", "placementId", "revision", "representation", "review"):
            if not row.get(key):
                errors.append(f"{row.get('variantId')}: missing {key}")
        if not row.get("dependencies"):
            errors.append(f"{row.get('variantId')}: missing dependency closure")
        used.update(row.get("dependencies", []))
        if row.get("review", {}).get("runtime") not in {"pending", "partial", "passed"}:
            errors.append(f"{row.get('variantId')}: invalid runtime review")
    for dep in dependencies:
        if dep.get("location") not in {"public", "repository", "artifact"} or not safe_path(dep.get("path")):
            errors.append(f"{dep.get('id')}: unsafe dependency location")
        if not SHA.fullmatch(str(dep.get("sha256", ""))) or not isinstance(dep.get("bytes"), int) or dep["bytes"] <= 0:
            errors.append(f"{dep.get('id')}: invalid byte lock")
    if used != set(dep_ids):
        errors.append(f"Dependency closure mismatch: {sorted(used.symmetric_difference(dep_ids))}")
    return errors


def canonical(manifest: dict) -> str:
    return json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"


def check_copies(manifest: dict, root: Path) -> list[str]:
    errors = []
    packaged = root / PACKAGED_ROSTER
    if not packaged.is_file() or packaged.read_text(encoding="utf-8") != canonical(manifest):
        errors.append(f"Stale or missing frozen release copy: {PACKAGED_ROSTER.as_posix()}")
    for source, target in COMPANIONS:
        if (not (root / source).is_file() or not (root / target).is_file()
                or (root / source).read_text(encoding="utf-8") != (root / target).read_text(encoding="utf-8")):
            errors.append(f"Runtime recipe mirrors differ or are missing: {source.as_posix()} and {target.as_posix()}")
    return errors


def runtime_evidence(roster: dict, root: Path, bindings: list[dict]) -> tuple[list[str], str]:
    frontend = json.loads((root / "frontend/src/data/classroomStarter.json").read_text(encoding="utf-8"))["entries"]
    api_data = root / "backend/app/data"
    api_roster = json.loads((api_data / "classroomStarter.json").read_text(encoding="utf-8"))["entries"]
    recipes = load_native_street_rows(api_data / "nativeStreetPilots.json")
    errors, digest = api_native_evidence(roster, api_roster, recipes)
    errors.extend(picker_binding_errors(roster, bindings))
    for entry in roster["entries"]:
        # Only the street compiler consumes the compact allowlist. The other
        # v1 rows describe historical saved placements. Query the real palette
        # for all nine current models, including their representation method.
        if entry["representation"] == "native-modules":
            errors.extend(binding_errors([entry], frontend, NATIVE_FIELDS, "Frontend runtime roster"))
    return errors, digest


def production_picker_bindings(root: Path) -> list[dict]:
    result = subprocess.run(["node", "frontend/scripts/check-catalogue-delivery.mjs", "--starter-bindings"],
                            cwd=root, capture_output=True, check=True, timeout=120)
    bindings = json.loads(result.stdout)
    if not isinstance(bindings, list) or any(not isinstance(row, dict) for row in bindings):
        raise ValueError("The production picker returned invalid bindings")
    return bindings


def inspect_dependency(dep: dict, *, root: Path, public_root: Path, artifact_root: Path | None) -> dict:
    location = dep["location"]
    base = {"repository": root, "public": public_root, "artifact": artifact_root}[location]
    result = {"id": dep["id"], "status": "missing", "location": location, "path": dep["path"]}
    if base is None:
        result["status"] = "unpackaged"
        return result
    path = base / dep["path"]
    if not path.is_file():
        return result
    data = path.read_bytes()
    if data.startswith(LFS):
        result["status"] = "unhydrated"
        return result
    if dep.get("normalizeText"):
        data = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    result.update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    result["status"] = "verified" if result["bytes"] == dep["bytes"] and result["sha256"] == dep["sha256"] else "revision-mismatch"
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("check", "sync", "preflight"))
    parser.add_argument("--public-root", type=Path, default=ROOT / "frontend/public")
    parser.add_argument("--artifact-root", type=Path)
    parser.add_argument("--require-release", action="store_true", help="Also require packaged assets and accepted runtime reviews")
    parser.add_argument("--report", type=Path, help="Write a diagnostic JSON report (use an ignored artifact directory)")
    args = parser.parse_args()
    manifest = json.loads((ROOT / SOURCE).read_text(encoding="utf-8"))
    errors = validate(manifest)
    if errors:
        print("\n".join(errors))
        return 1
    if args.command == "sync":
        packaged = ROOT / PACKAGED_ROSTER
        packaged.parent.mkdir(parents=True, exist_ok=True)
        packaged.write_text(canonical(manifest), encoding="utf-8", newline="\n")
    errors.extend(check_copies(manifest, ROOT))
    results = []
    bindings = []
    api_digest = None
    if args.command == "preflight":
        results = [inspect_dependency(dep, root=ROOT, public_root=args.public_root, artifact_root=args.artifact_root)
                   for dep in manifest["dependencies"]]
        errors.extend(f"{row['status']}: {row['id']}" for row in results if row["status"] != "verified")
        try:
            bindings = production_picker_bindings(ROOT)
            runtime_errors, api_digest = runtime_evidence(manifest, ROOT, bindings)
            errors.extend(runtime_errors)
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
            errors.append(f"Could not verify the runtime catalogues: {exc}")
    if args.require_release:
        if args.command != "preflight":
            errors.append("--require-release requires preflight; metadata alone cannot qualify a release")
        errors.extend(f"Unpackaged dependency: {dep['id']}" for dep in manifest["dependencies"] if dep["location"] == "artifact")
        errors.extend(f"Runtime review pending: {row['variantId']}" for row in manifest["entries"] if row["review"]["runtime"] != "passed")
        for row in manifest["entries"]:
            evidence = row["review"].get("evidence")
            if not safe_path(evidence) or not (ROOT / evidence).is_file():
                errors.append(f"Missing runtime review evidence: {row['variantId']}")
    report = {"schema": RECEIPT_SCHEMA, "release": manifest["releaseId"], "command": args.command, "dependencies": results, "errors": errors,
              "picker_bindings": bindings, "api_native_recipes_sha256": api_digest,
              "roster_sha256": hashlib.sha256(canonical(manifest).encode("utf-8")).hexdigest(),
              "runtime_reviews_required": args.require_release}
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(canonical(report), encoding="utf-8")
    print(f"{manifest['releaseId']}: {len(manifest['entries'])} exact variants, {len(manifest['dependencies'])} pinned dependencies")
    if results:
        print(json.dumps(dict(Counter(row["status"] for row in results)), sort_keys=True))
    for error in errors:
        print(error)
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
