"""Trusted Blender entry point. Read only the compiled numerical recipe, never uploads."""

import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from envelope import build
from kit import Kit, join_finishes

start = time.monotonic()
src, dst = sys.argv[sys.argv.index("--") + 1 :]
root = Path(dst)
root.mkdir(exist_ok=True)
spec = json.loads(Path(src).read_text(encoding="utf-8-sig"))
d = spec["dimensions"]


def stage(name):
    print("ARCH " + name, flush=True)


def compile_mesh(lite):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Kit(root, lite)
    delta = build(k, spec)
    stage("materials")
    k.mesh(delta)
    if not lite:
        bpy.ops.wm.save_as_mainfile(filepath=str(root / "editable.blend"), compress=True)
    join_finishes()
    out = root / ("district.glb" if lite else "building.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    return out, delta


def clean_import(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    points = []
    triangles = 0
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        points.extend(obj.matrix_world @ Vector(p) for p in obj.bound_box)
        triangles += len(obj.data.loop_triangles)
    mins = Vector(tuple(map(min, zip(*points))))
    maxs = Vector(tuple(map(max, zip(*points))))
    dims = maxs - mins
    if abs(mins.z) > 0.004 or not all(math.isfinite(x) and x > 0 for x in dims):
        raise ValueError("Ground or bounds failed")
    if dims.z < d["height"] - 0.02 or dims.x < d["width"] - 0.02 or dims.y < d["depth"] - 0.02:
        raise ValueError("Missing envelope")
    if path.stat().st_size > 28_000_000 or triangles > 500000:
        raise ValueError("Model exceeds review limits")
    return dict(
        triangles=triangles,
        bytes=path.stat().st_size,
        bounds_m=list(dims),
        ground=mins.z,
        hash=hashlib.sha256(path.read_bytes()).hexdigest(),
        meshes=len(bpy.context.scene.objects),
    )


def look(obj, at):
    obj.rotation_euler = (Vector(at) - obj.location).to_track_quat("-Z", "Y").to_euler()


def inspection(info, delta):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = {"quick": 2, "standard": 5, "premium": 12}[spec["quality"]]
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = os.getenv("BLENDER_DENOISE", "1") == "1"
    if not scene.cycles.use_denoising:
        scene.cycles.samples *= 3
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = scene.render.resolution_y = {
        "quick": 384,
        "standard": 640,
        "premium": 880,
    }[spec["quality"]]
    scene.world = bpy.data.worlds.new("Daylight")
    scene.world.color = (0.82, 0.88, 0.99)
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes.get("Background")
    sky.inputs[0].default_value = (0.72, 0.81, 0.96, 1)
    sky.inputs[1].default_value = 0.62
    scene.view_settings.view_transform = "AgX" if bpy.app.version >= (4, 0, 0) else "Filmic"
    scene.view_settings.exposure = 0.44
    bpy.ops.mesh.primitive_plane_add(size=1600, location=(0, 0, -0.008))
    ground = bpy.data.materials.new("Ground")
    ground.diffuse_color = (0.46, 0.49, 0.52, 1)
    bpy.context.object.data.materials.append(ground)
    bpy.ops.object.light_add(type="SUN", location=(-12, -14, 19))
    sun = bpy.context.object
    sun.data.energy = 3.55
    sun.data.angle = 0.145
    sun.data.color = (1, 0.89, 0.77)
    look(sun, (0, 0, 0))
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    w, depth_extent, h = info["bounds_m"]
    centre = Vector((0, 0, h * 0.497))
    size = max(w, h, depth_extent)
    front = delta
    pitch = d["width"] / spec["bays"]
    from facades import entrances

    door = -d["width"] / 2 + (entrances(spec)[0] + 0.5) * pitch
    hand = 1 if door < 0 else -1
    views = {}

    def shot(name, pos, target, scale=0, lens=52):
        cam.location = pos
        look(cam, target)
        cam.data.type = "ORTHO" if scale else "PERSP"
        cam.data.clip_end = 1800
        cam.data.ortho_scale = scale or 1
        cam.data.lens = lens
        scene.render.filepath = str(root / (name + ".png"))
        bpy.ops.render.render(write_still=True)
        views[name] = dict(position=list(pos), target=list(target), scale=scale, lens=lens)

    for name, axis in [
        ("front", (0, -1, 0)),
        ("rear", (0, 1, 0)),
        ("left", (-1, 0, 0)),
        ("right", (1, 0, 0)),
    ]:
        shot(
            name,
            centre + Vector(axis) * size * 2,
            centre,
            1.12 * max(h, w if axis[1] else depth_extent),
        )
    for name, axis in [
        ("corner", (0.43, -1, 0.26)),
        ("back", (-0.64, 1, 0.29)),
        ("aerial", (0.64, -1, 1.15)),
    ]:
        a = Vector(axis).normalized()
        dist = max(1.72 * h, 1.52 * w, 1.38 * depth_extent) + max(depth_extent, w) * 0.57
        shot(name, centre + a * dist, centre)
    shot(
        "street",
        (-0.33 * w, -depth_extent / 2 - max(w, h) * 1.35, 1.62),
        (0, front + 0.35, h * 0.44),
        lens=42,
    )
    shot(
        "entry",
        (door + hand * 1.4, front - 8, 2.42),
        (door, front, d["entry"] + 0.55),
        lens=37,
    )
    shot(
        "detail",
        (hand * pitch * 0.62, front - 5.8, d["entry"] + 1.41),
        (hand * pitch * 0.75, front, d["entry"] + 2.1),
        lens=44,
    )
    return views


stage("geometry")
low, _ = compile_mesh(True)
lod = clean_import(low)
full, offset = compile_mesh(False)
stats = clean_import(full)
stage("rendering")
before = time.monotonic()
cameras = inspection(stats, offset)
stage("optimizing")
stats.update(
    lod=lod,
    cameras=cameras,
    build_seconds=before - start,
    render_seconds=time.monotonic() - before,
    blender=bpy.app.version_string,
)
(root / "report.json").write_text(json.dumps(stats, indent=2))
