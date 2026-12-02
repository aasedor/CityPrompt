"""Deterministic checks on the Junction loft generator. Run: pytest tools/catalogue_junction_loft_pilot"""
import hashlib
import importlib.util
import json
import struct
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
    outs = [c[2] for c in build.CORBEL]
    assert outs == sorted(outs) and outs[-1] < .2


def test_the_rooftop_stands_inside_the_parapet():
    x0, x1, y0, y1, _ = build.ADDITION
    px0, px1, py0, py1, ph = build.PERGOLA
    mx0, mx1, my0, my1, _ = build.MECH
    inner = (build.WALL, build.WIDTH - build.WALL, build.WALL, build.DEPTH - build.WALL)
    for a0, a1, b0, b1 in ((x0, x1, y0, y1), (px0, px1, py0, py1), (mx0, mx1, my0, my1)):
        assert inner[0] < a0 < a1 < inner[1] and inner[2] < b0 < b1 < inner[3]
    assert abs(py1 - y0) < 1e-9, 'the pergola runs back to the addition'
    assert mx0 > px1, 'the enclosure stands east of the pergola'
    posts = [t for t in tris('timber') if all(py0 + .2 - 1e-6 <= p[1] <= py0 + .46 + 1e-6 for p in t) and max(p[2] for p in t) - min(p[2] for p in t) > ph - .01]
    assert len({round(centroid(t)[0], 1) for t in posts}) >= 7


def test_entrances():
    doors = build.entrances()
    kinds = sorted(d['kind'] for d in doors)
    assert kinds == ['loading door', 'side doors', 'side doors', 'street doors', 'street doors']
    assert all(d['rise_m'] == build.GROUND for d in doors)
    assert all(d['clear_width_m'] >= 1.5 for d in doors)
