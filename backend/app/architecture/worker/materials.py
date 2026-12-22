"""Seamless metric textures synthesised locally, shared across every part of a finish."""

import bpy
import numpy as np

PALETTE = {
    "red brick": "984838",
    "brown brick": "77483b",
    "historic brick": "965645",
    "sandstone": "b57959",
    "brownstone": "985c46",
    "limestone": "d5c6a8",
    "concrete": "a6a19a",
    "stucco": "e1d4bf",
    "wood siding": "976548",
    "timber": "623825",
    "painted metal": "292e31",
    "weathered metal": "485552",
    "glass": "45637a",
    "membrane": "444449",
    "shingles": "505a62",
    "clay tiles": "984b31",
    "bronze": "be9150",
    "shadow": "231e1e",
    "light": "ffddab",
    "ivory": "ddd8ca",
    "pale glass": "76909c",
    "rock": "80503b",
    "balustrade": "9bb7c4",
}


def period(name):
    if "brick" in name:
        return (1.8, 1.8)
    if name in ("wood siding", "shingles", "clay tiles"):
        return (2.4, 2.4)
    return (2, 2)


def generate(name, folder):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    rgb = np.array(list(bytes.fromhex(PALETTE[name]))) / 255.0
    shader.inputs["Base Color"].default_value = (*rgb**2.2, 1)
    metal = "metal" in name or name == "bronze"
    glass = "glass" in name or name == "balustrade"
    if name == "balustrade":
        shader.inputs["Alpha"].default_value = 0.44
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        else:
            mat.blend_method = "BLEND"
    shader.inputs["Roughness"].default_value = 0.23 if glass else 0.42 if metal else 0.78
    shader.inputs["Metallic"].default_value = 0.6 if metal else 0.18 if glass else 0
    if name in ("light", "shadow", "rock", "ivory", "bronze") or metal or glass:
        return mat
    size = 384 if "brick" in name else 256
    rng = np.random.default_rng(sum(map(ord, name)))
    y, x = np.indices((size, size)) / size
    tone = rng.normal(0, 0.045, (size, size))
    if "brick" in name:
        # Eight 225 mm units per repeat with twenty-four 75 mm courses.
        row = np.floor(y * 24).astype(int)
        col = x * 8 + (row % 2) / 2
        joints = (np.mod(col, 1) < 0.048) | (np.mod(y * 24, 1) < 0.115)
        tone += rng.normal(0, 0.115, (24, 8))[row, np.floor(col).astype(int) % 8]
    elif name in ("wood siding", "timber"):
        tone += 0.10 * np.sin(9 * x + np.sin(y * 17) + 260 * y)
        if name == "wood siding":
            tone -= 0.25 * (np.mod(y * 12, 1) < 0.07)
    elif name in ("shingles", "clay tiles"):
        tone += 0.16 * np.sin(x * 20 * np.pi) - 0.28 * (np.mod(y * 8, 1) < 0.06)
    else:
        tone += 0.025 * np.sin(7 * x + 5 * y) + 0.021 * np.cos(52 * x - 22 * y)
    array = np.clip(rgb[None, None, :] * (1 + tone[:, :, None]), 0, 1)
    if "brick" in name:
        array[joints] = [0.645, 0.565, 0.495]
    rgba = np.concatenate((array, np.ones((size, size, 1))), axis=2).astype("float32")
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(folder / (name + ".png"))
    img.file_format = "PNG"
    img.save()
    img.pack()
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = img
    mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    return mat
