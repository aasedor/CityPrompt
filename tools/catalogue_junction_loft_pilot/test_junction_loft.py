"""Deterministic checks on the Junction loft generator. Run: pytest tools/catalogue_junction_loft_pilot"""
import hashlib
import importlib.util
import json
import struct
from itertools import pairwise
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('junction_build', HERE / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

IDENTITY = {'archetype_id': build.ARCHETYPE, 'variant_id': build.VARIANT}
CLAY = build.build()
DATA = CLAY.glb(build.PALETTE, IDENTITY)
DOCUMENT = json.loads(DATA[20:20 + struct.unpack('<I', DATA[12:16])[0]])
FACES = {'front': build.FRONT, 'east': build.EAST, 'back': build.BACK}


def tris(role):
    return [face[:3] for face in CLAY.triangles.get(role, [])]


def local(face, p):
    dx, dy = p[0] - face.o[0], p[1] - face.o[1]
    return dx * face.a[0] + dy * face.a[1], dx * face.out[0] + dy * face.out[1], p[2]


def centroid(t):
    return tuple(sum(p[i] for p in t) / 3 for i in range(3))


def test_build_is_deterministic_and_matches_the_recorded_candidate():
    assert build.build().glb(build.PALETTE, IDENTITY) == DATA
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    assert hashlib.sha256(DATA).hexdigest() == record['model_sha256'], 'generator output no longer matches the recorded candidate; build a new version'
    assert len(DATA) == record['model_bytes']


def test_container_matches_the_clay_library_convention():
    assert 'textures' not in DOCUMENT and 'images' not in DOCUMENT
    assert len(DOCUMENT['nodes']) == len(DOCUMENT['meshes']) == len(DOCUMENT['materials']) <= 20
    for node in DOCUMENT['nodes']:
        assert node['name'].startswith('CLAY_') and node['extras']['representation_kind'] == 'architectural_clay'
        assert node['extras']['variant_id'] == build.VARIANT


def test_nothing_below_grade_and_the_recorded_envelope():
    lo, hi = CLAY.bounds()
    assert abs(lo[2]) < 1e-9 and hi[2] < 18.0
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    native = record['native_dimensions_m']
    assert abs(hi[0] - lo[0] - native['width']) < 1e-3 and abs(hi[1] - lo[1] - native['depth']) < 1e-3 and abs(hi[2] - native['height']) < 1e-3


def test_no_room_surface_stands_inside_a_window_or_door_opening():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            (a, b), (c, d) = o['u'], o['z']
            for t in tris('interior') + tris('floor') + tris('beam'):
                u, n, z = local(face, centroid(t))
                assert not (a + 1e-6 < u < b - 1e-6 and c + 1e-6 < z < d - 1e-6 and -build.WALL + 1e-6 < n < 1e-6), (key, o['kind'], t)


def test_mortar_joints_never_cross_an_opening():
    for key in ('front', 'east'):
        face = FACES[key]
        for t in tris('mortar'):
            u, n, z = local(face, centroid(t))
            if abs(n - .003) > 1e-6:
                continue
            for o in build.OPENINGS[key]:
                (a, b), (c, d) = o['u'], o['z']
                assert not (a < u < b and c < z < d), (key, o['kind'])


def test_every_window_and_door_has_glass_set_back_in_its_reveal():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            if o['kind'] == 'loading':
                continue
            (a, b), (c, d) = o['u'], o['z']
            found = [t for t in tris('glass') if all(a - 1e-6 <= local(face, p)[0] <= b + 1e-6 and c - 1e-6 <= p[2] <= d + 1e-6
                                                     and -build.WALL < local(face, p)[1] < -.02 for p in t)]
            assert found, (key, o['kind'], o['u'])


def test_ground_floor_arches_rise_to_their_crowns():
    arched = [o for o in build.OPENINGS['front'] if 'arch' in o]
    assert len(arched) == 6
    for o in arched:
        pts, _ = build.arc(o)
        spring, rise = o['arch']
        assert abs(pts[0][1] - spring) < 1e-9 and abs(pts[-1][1] - spring) < 1e-9
        assert abs(max(z for _, z in pts) - (spring + rise)) < 1e-9
        assert abs(pts[0][0] - o['u'][0]) < 1e-9 and abs(pts[-1][0] - o['u'][1]) < 1e-9
    doors = [k for k, o in enumerate(arched) if o['kind'] == 'door']
    assert doors == list(build.FRONT_DOORS)


def test_pilasters_carry_joints_and_the_corbels_step_out():
    w, out = build.PILASTER
    for x in build.FRONT_PIERS[1:-1]:
        joints = [t for t in tris('mortar') if all(abs(p[1] + out + .003) < 1e-6 and x - w / 2 - 1e-6 <= p[0] <= x + w / 2 + 1e-6 for p in t)]
        assert len(joints) > 100, x
        face = [p for t in tris('brick') for p in t if abs(p[1] + out) < 1e-6 and x - w / 2 - 1e-6 <= p[0] <= x + w / 2 + 1e-6]
        assert abs(max(p[2] for p in face) - build.WALL_TOP) < 1e-6, 'the pier rises through the frieze to the coping'
        base = [p for t in tris('stone') for p in t if abs(p[1] + out + .03) < 1e-6 and x - w / 2 - .03 - 1e-6 <= p[0] <= x + w / 2 + .03 + 1e-6]
        assert base and max(p[2] for p in base) <= build.PLINTH + 1e-6, 'the base course returns round the pier'
    outs = [c[2] for c in build.CORBEL]
    assert outs == sorted(outs) and outs[-1] < out, 'the corbels stay within the pier faces'


def test_the_rooftop_stands_inside_the_parapet():
    x0, x1, y0, y1, _ = build.ADDITION
    px0, px1, py0, py1, ph = build.PERGOLA
    mx0, mx1, my0, my1, _ = build.MECH
    inner = (build.WALL, build.WIDTH - build.WALL, build.WALL, build.DEPTH - build.WALL)
    for a0, a1, b0, b1 in ((x0, x1, y0, y1), (px0, px1, py0, py1), (mx0, mx1, my0, my1)):
        assert inner[0] < a0 < a1 < inner[1] and inner[2] < b0 < b1 < inner[3]
    assert abs(py1 - y0) < 1e-9, 'the pergola runs back to the addition'
    assert mx0 > px1, 'the enclosure stands east of the pergola'
    posts = [t for t in tris('timber') if all(py0 + .18 - 1e-6 <= p[1] <= py0 + .48 + 1e-6 for p in t) and max(p[2] for p in t) - min(p[2] for p in t) > ph - .01]
    xs = sorted(centroid(t)[0] for t in posts)
    assert 1 + sum(b - a > 1.0 for a, b in pairwise(xs)) == build.POSTS
    rafters = [t for t in tris('timber') if min(p[2] for p in t) >= build.ROOF + .2 + ph + .40 - 1e-6 and max(p[0] for p in t) - min(p[0] for p in t) <= .1 + 1e-6]
    slab_soffit = build.ROOF + build.ADDITION[4]
    assert rafters and max(p[1] for t in rafters for p in t) < y0 - .15, 'the rafters stop short of the slab edge'
    assert all(abs(p[2] - slab_soffit) > .02 for t in rafters for p in t), 'no rafter face in the slab soffit plane'


def test_entrances():
    doors = build.entrances()
    kinds = sorted(d['kind'] for d in doors)
    assert kinds == ['loading door', 'side doors', 'side doors', 'street doors', 'street doors']
    assert all(d['rise_m'] == build.GROUND for d in doors)
    assert all(d['clear_width_m'] >= 1.5 for d in doors)


def test_doors_are_leaves_not_a_window_grid():
    """No glass pane and no glazing bar of a fixed light runs across a leaf: inside each
    leaf the glass stops at its own stiles and kick panel."""
    for key in ('front', 'east'):
        face = FACES[key]
        for o in build.OPENINGS[key]:
            if o['kind'] != 'door':
                continue
            cu = sum(o['u']) / 2
            pair = build.door_pair(o)
            for p, q in ((cu - pair / 2, cu), (cu, cu + pair / 2)):
                for t in tris('glass'):
                    pts = [local(face, v) for v in t]
                    if not all(-build.WALL < n < 0 and o['z'][0] - 1e-6 <= z <= o['z'][0] + build.DOOR_H + 1e-6 for _, n, z in pts):
                        continue
                    us = [u for u, _, _ in pts]
                    if max(us) <= p + 1e-6 or min(us) >= q - 1e-6:
                        continue
                    assert min(us) >= p + .07 - 1e-6 and max(us) <= q - .07 + 1e-6, (key, cu, 'glass crosses a stile')
                    assert min(z for *_, z in pts) >= o['z'][0] + build.KICK - 1e-6, (key, cu, 'glass in the kick panel')


def test_no_pier_or_frieze_stands_inside_the_walls():
    inner = (build.WALL, build.WIDTH - build.WALL, build.WALL, build.DEPTH - build.WALL)
    for role in ('brick', 'stone'):
        for t in tris(role):
            x, y, z = centroid(t)
            assert not (inner[0] + .1 < x < inner[1] - .1 and inner[2] + .1 < y < inner[3] - .1 and z > build.ROOF + 1e-6), (role, x, y, z)


def test_no_interior_plane_reaches_the_parapet():
    for t in tris('interior'):
        assert max(p[2] for p in t) <= build.TOP_CEILING + 1e-6 or min(p[2] for p in t) >= build.ROOF + 1e-6, t
