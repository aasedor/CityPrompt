import copy
import hashlib
import importlib.util
import json
import sys
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("classroom_release", Path(__file__).parents[1] / "classroom_release.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def manifest():
    return json.loads((release.ROOT / release.SOURCE).read_text(encoding="utf-8"))


def test_committed_roster_and_generated_copies_agree():
    data = manifest()
    assert release.validate(data) == []
    assert release.check_copies(data, release.ROOT) == []
    assert all((release.ROOT / row["review"]["evidence"]).is_file() for row in data["entries"])


def test_sync_only_writes_the_packaged_acceptance_roster(tmp_path, monkeypatch):
    data = manifest()
    def put(path, raw):
        target = tmp_path / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        return target

    put(release.SOURCE, release.canonical(data).encode())
    frontend = put("frontend/src/data/classroomStarter.json", b'{"entries":[{"variantId":"another-frontend-entry"}]}')
    backend = put("backend/app/data/classroomStarter.json", b'{"entries":[{"variantId":"another-api-entry"}]}')
    source = put("frontend/src/data/nativeStreetPilots.json", b'[{"id":"frontend"}]')
    target = put("backend/app/data/nativeStreetPilots.json", b'[{"id":"api"}]')
    originals = {file: file.read_bytes() for file in (frontend, backend, source, target)}
    monkeypatch.setattr(release, "ROOT", tmp_path)
    monkeypatch.setattr(sys, "argv", ["classroom_release", "sync"])
    assert release.main() == 1  # Report the divergent runtime recipe mirrors.
    assert {file: file.read_bytes() for file in originals} == originals
    assert (tmp_path / "backend/app/data/classroomReleaseStarterV2.json").read_bytes() == release.canonical(data).encode()


def test_selected_picker_bindings_reject_missing_changed_and_ambiguous_variants():
    data = manifest()
    fields = ("domain", "archetypeId", "variantId", "placementId", "revision", "method")
    live = [{key: row[key] for key in fields} for row in data["entries"]]
    assert release.picker_binding_errors(data, [*live, dict(live[0], variantId="outside-the-release")]) == []
    live[1] = dict(live[1], placementId="replacement")
    live[2] = dict(live[2], revision="unreviewed")
    removed = live.pop(0)
    errors = release.picker_binding_errors(data, [*live, live[3]])
    assert len(errors) == 4
    assert all(any(variant in error for error in errors) for variant in
               (removed["variantId"], live[0]["variantId"], live[1]["variantId"], live[3]["variantId"]))


def test_release_preflight_verifies_the_runtime_bindings_bytes_and_review_files(tmp_path, monkeypatch):
    data = manifest()
    native = [row for row in data["entries"] if row["representation"] == "native-modules"]
    recipes = [{"id": row["variantId"], "sourceArchetypeId": row["archetypeId"],
                "sourceRecipeSha256": row["revision"]} for row in native]

    def put(path, contents):
        target = tmp_path / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(contents)
        return target

    for dep in data["dependencies"]:
        raw = release.canonical(recipes).encode() if dep["path"].endswith("nativeStreetPilots.json") else dep["id"].encode()
        base = Path("frontend/public") if dep["location"] == "public" else Path()
        put(base / dep["path"], raw)
        dep.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
    put("backend/app/data/nativeStreetPilots.json", release.canonical(recipes).encode())
    put(release.SOURCE, release.canonical(data).encode())
    put(release.PACKAGED_ROSTER, release.canonical(data).encode())
    for row in data["entries"]:
        put(row["review"]["evidence"], b"Preparatory-site runtime review fixture")
    put("frontend/src/data/classroomStarter.json", release.canonical({"entries": data["entries"]}).encode())
    backend = put("backend/app/data/classroomStarter.json", release.canonical({"entries": native}).encode())
    picker = [{key: entry[key] for key in ("domain", "archetypeId", "variantId", "placementId", "revision", "method")}
              for entry in data["entries"]]
    monkeypatch.setattr(release, "ROOT", tmp_path)
    monkeypatch.setattr(release, "production_picker_bindings", lambda _: picker)
    report = tmp_path / "report.json"
    monkeypatch.setattr(sys, "argv", ["classroom_release", "preflight", "--require-release", "--report", str(report)])
    assert release.main() == 0
    receipt = json.loads(report.read_bytes())
    assert receipt["picker_bindings"] == picker
    assert all(row["status"] == "verified" and row["sha256"] for row in receipt["dependencies"])
    assert len(receipt["api_native_recipes_sha256"]) == 64

    backend.write_text(release.canonical({"entries": native[1:]}), encoding="utf-8")
    picker[0]["revision"] = "different-picker-revision"
    picker[1]["method"] = "wrong-geometry"
    (tmp_path / data["entries"][0]["review"]["evidence"]).unlink()
    assert release.main() == 1
    errors = json.loads(report.read_bytes())["errors"]
    assert any("API native street roster" in e and native[0]["variantId"] in e for e in errors)
    assert any("Production picker" in e and picker[0]["variantId"] in e for e in errors)
    assert any("Production picker" in e and "method" in e for e in errors)
    assert any("Missing runtime review evidence" in e for e in errors)


def test_unknown_or_unreferenced_dependency_is_not_silently_ignored():
    data = manifest()
    data["entries"][0]["dependencies"].append("missing")
    assert any("closure mismatch" in error for error in release.validate(data))


@pytest.mark.parametrize("path", ["../secret", "C:/secret", "/secret", "a/../../secret", "a\\secret"])
def test_manifest_cannot_escape_its_asset_root(path):
    data = manifest()
    data["dependencies"][0]["path"] = path
    assert any("unsafe" in error for error in release.validate(data))


def test_preflight_distinguishes_missing_pointer_corruption_and_exact_bytes(tmp_path):
    data = b"glTF exact reviewed bytes"
    dep = dict(id="test", location="public", path="test.glb", bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    def inspect():
        return release.inspect_dependency(dep, root=tmp_path, public_root=tmp_path, artifact_root=None)["status"]
    assert inspect() == "missing"
    path = tmp_path / "test.glb"
    path.write_bytes(release.LFS + b"\noid sha256:test\nsize 42\n")
    assert inspect() == "unhydrated"
    path.write_bytes(data[:-1] + b"!")
    assert inspect() == "revision-mismatch"
    path.write_bytes(data)
    assert inspect() == "verified"
    dep["location"] = "artifact"
    assert inspect() == "unpackaged"


def test_text_byte_locks_are_portable_but_binary_bytes_are_exact(tmp_path):
    (tmp_path / "recipe.json").write_bytes(b"{}\r\n")
    dep = dict(id="recipe", location="repository", path="recipe.json", bytes=3,
               sha256=hashlib.sha256(b"{}\n").hexdigest(), normalizeText=True)
    assert release.inspect_dependency(dep, root=tmp_path, public_root=tmp_path, artifact_root=None)["status"] == "verified"
    dep.pop("normalizeText")
    assert release.inspect_dependency(dep, root=tmp_path, public_root=tmp_path, artifact_root=None)["status"] == "revision-mismatch"


def test_roster_does_not_implicitly_activate_candidates():
    rows = manifest()["entries"]
    assert len(rows) == 9
    native = [row for row in rows if row["representation"] == "native-modules"]
    assert len(native) == 2
    assert all(row["review"]["asset"] == "candidate" for row in native)
    # Bounded runtime acceptance never promotes a source asset to keeper status.
    bindings = json.loads((release.ROOT / "seed/classroom-release/model-bindings.json").read_text(encoding="utf-8"))
    assert all(row["metadata"]["rlasm"]["keeper_approved"] is False for row in bindings["entries"])
