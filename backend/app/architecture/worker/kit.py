"""Blender Z up, street in -Y. One mesh per material and assembly before export."""

import math
from collections import defaultdict

import bpy
from materials import generate, period
from mathutils import Vector


class Kit:
    def __init__(self, folder, lightweight):
        self.folder = folder
        self.simple = lightweight
        self.group = "Shell"
        self.data = defaultdict(lambda: ([], []))
        self.materials = {}

    def shape(self, mat, points, faces):
        v, f = self.data[self.group, mat]
        n = len(v)
        v.extend(points)
        f.extend([tuple(i + n for i in face) for face in faces])

    def box(self, mat, x, y, z, w, d, h, bevel=0):
        if min(w, d, h) <= 0:
            raise ValueError(f"Invalid component {self.group} {mat}, {w,d,h}")
        # Chamfer the four long edges and the two perimeter rings on exposed trim.
        b = min(bevel, w * 0.24, d * 0.24, h * 0.24) if not self.simple else 0

        def ring(t, shrink):
            return [
                (x + i * (w / 2 - shrink), y + j * (d / 2 - shrink), t) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            ]

        lo = z - h / 2
        hi = z + h / 2
        rings = [ring(lo, b), ring(hi, b)]
        if b:
            rings[1:1] = [ring(lo + b, 0), ring(hi - b, 0)]
        self.loft(mat, rings)

    def loft(self, mat, rings):
        n = len(rings[0])
        faces = [
            tuple(reversed(range(n))),
            tuple(range(n * (len(rings) - 1), n * len(rings))),
        ]
        for base in range(0, (len(rings) - 1) * n, n):
            for i in range(n):
                j = (i + 1) % n
                faces.append((base + i, base + j, base + j + n, base + i + n))
        self.shape(mat, [p for row in rings for p in row], faces)

    def bar(self, mat, start, end, r, n=6):
        a, b = Vector(start), Vector(end)
        axis = (b - a).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        ring = [(math.cos(i * math.tau / n) * u + math.sin(i * math.tau / n) * v) * r for i in range(n)]
        self.loft(mat, [[tuple(q + t) for t in ring] for q in (a, b)])

    def fence(self, a, b, height, ornate=False):
        a, b = Vector(a), Vector(b)
        n = max(1, round((a - b).xy.length / (0.17 if not self.simple else 0.37)))
        for z, r in ((height, 0.033), (0.12, 0.018)):
            self.bar("painted metal", a + Vector((0, 0, z)), b + Vector((0, 0, z)), r)
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            x, y, z = p
            end = i in (0, n)
            self.bar(
                "painted metal",
                p,
                (x, y, z + height),
                0.058 if end else 0.015,
                8 if end else 5,
            )
            if end:
                for dz, w, h in [
                    (0.10, 0.16, 0.18),
                    (0.22, 0.138, 0.04),
                    (height - 0.09, 0.14, 0.06),
                    (height + 0.01, 0.17, 0.066),
                ]:
                    self.box("painted metal", x, y, z + dz, w, w, h, 0.009)
                if self.simple:
                    self.bar(
                        "bronze",
                        (x, y, z + height + 0.04),
                        (x, y, z + height + 0.11),
                        0.041,
                        8,
                    )
                else:
                    profile = [
                        (0.04, 0.04),
                        (0.065, 0.052),
                        (0.076, 0.025),
                        (0.105, 0.053),
                        (0.135, 0.056),
                        (0.165, 0.042),
                        (0.184, 0.016),
                    ]
                    self.loft(
                        "bronze",
                        [
                            [
                                (
                                    x + r * math.cos(i * math.tau / 12),
                                    y + r * math.sin(i * math.tau / 12),
                                    z + height + h,
                                )
                                for i in range(12)
                            ]
                            for h, r in profile
                        ],
                    )
            elif ornate and not self.simple:
                for dz in (0.31, 0.63):
                    self.bar("painted metal", (x, y, z + dz), (x, y, z + dz + 0.06), 0.029)
                if i % 2 == 1:
                    # Forged open diamond following the inclined handrail.
                    t = (b - a).normalized() * 0.087
                    mid = p + Vector((0, 0, height * 0.53))
                    points = [
                        mid + Vector((0, 0, 0.21)),
                        mid + t,
                        mid - Vector((0, 0, 0.21)),
                        mid - t,
                    ]
                    for j in range(4):
                        self.bar("painted metal", points[j - 1], points[j], 0.01, 4)

    def mesh(self, offset):
        for (group, name), (v, f) in self.data.items():
            if name not in self.materials:
                self.materials[name] = generate(name, self.folder)
            data = bpy.data.meshes.new(group + " " + name)
            data.from_pydata([(x, y + offset, z) for x, y, z in v], [], f)
            if data.validate():
                raise ValueError("Invalid mesh " + group)
            data.update()
            data.materials.append(self.materials[name])
            obj = bpy.data.objects.new(group + " " + name, data)
            bpy.context.collection.objects.link(obj)
            if not any(node.type == "TEX_IMAGE" for node in self.materials[name].node_tree.nodes):
                continue
            uv = data.uv_layers.new()
            sx, sy = period(name)
            for face in data.polygons:
                a, b, c = map(abs, face.normal)
                u = 1 if a > max(b, c) else 0
                t = 1 if c > max(a, b) else 2
                for i in face.loop_indices:
                    pt = data.vertices[data.loops[i].vertex_index].co
                    uv.data[i].uv = (pt[u] / sx, pt[t] / sy)


def join_finishes():
    groups = defaultdict(list)
    for obj in bpy.context.scene.objects:
        groups[obj.data.materials[0].name].append(obj)
    for key, items in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in items:
            o.select_set(True)
        bpy.context.view_layer.objects.active = items[0]
        if len(items) > 1:
            bpy.ops.object.join()
        items[0].name = "Finish " + key
