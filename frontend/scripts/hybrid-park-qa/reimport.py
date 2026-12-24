"""Run with Blender in background mode, with the QA folder after --."""
import bpy
import json
from pathlib import Path
import sys

out = Path(sys.argv[-1])
metrics = json.loads((out / "metrics.json").read_text())
results = []
for row in metrics:
    name = f"{row['style']}-{round(row['factor']*100)}-LOD{row['lod']}.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(out / name))
    meshes = [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]
    triangles = sum(len(ob.data.polygons) for ob in meshes)
    colours = all(ob.data.color_attributes for ob in meshes)
    low = min((ob.matrix_world @ corner.co).z for ob in meshes for corner in ob.data.vertices)
    assert colours and triangles == row["triangles"] and abs(low + .2) < .002, (name, triangles, colours, low)
    results.append(dict(name=name, vertex_colours=colours, triangles=triangles, base=low))
    (out / "blender.json").write_text(json.dumps(results, indent=2))
assert len(results) == 60
print("Verified Blender imports", len(results))
