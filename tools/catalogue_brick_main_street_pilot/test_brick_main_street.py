"""Deterministic checks on the brick main street generator. Run: pytest tools/catalogue_brick_main_street_pilot"""
import hashlib
import importlib.util
import json
import struct
from itertools import pairwise
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('brick_main_street_build', HERE / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

IDENTITY = {'archetype_id': build.ARCHETYPE, 'variant_id': build.VARIANT}
CLAY = build.build()
DATA = CLAY.glb(build.PALETTE, IDENTITY)
DOCUMENT = json.loads(DATA[20:20 + struct.unpack('<I', DATA[12:16])[0]])
FACES = {'front': build.FRONT, 'west': build.WEST, 'back': build.BACK, 'east': build.EAST}


def tris(role):
    return [face[:3] for face in CLAY.triangles.get(role, [])]


def local(face, p):
    dx, dy = p[0] - face.o[0], p[1] - face.o[1]
    return dx * face.a[0] + dy * face.a[1], dx * face.out[0] + dy * face.out[1], p[2]


def centroid(t):
    return tuple(sum(p[i] for p in t) / 3 for i in range(3))


def glazed(key):
    return [o for o in build.OPENINGS[key] if o['kind'] in ('window', 'door')]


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
    assert abs(lo[2]) < 1e-9 and hi[2] < 12.0
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    native = record['native_dimensions_m']
    assert abs(hi[0] - lo[0] - native['width']) < 1e-3 and abs(hi[1] - lo[1] - native['depth']) < 1e-3 and abs(hi[2] - native['height']) < 1e-3


def test_no_room_surface_stands_inside_a_window_or_door_opening():
    for key, face in FACES.items():
        for o in glazed(key):
            (a, b), (c, d) = o['u'], o['z']
            for t in tris('interior') + tris('floor'):
                u, n, z = local(face, centroid(t))
                assert not (a + 1e-6 < u < b - 1e-6 and c + 1e-6 < z < d - 1e-6 and -build.WALL + 1e-6 < n < 1e-6), (key, o['kind'], t)


def test_mortar_joints_never_cross_an_opening():
    for key in ('front', 'west', 'back'):
        face = FACES[key]
        for t in tris('mortar'):
            u, n, z = local(face, centroid(t))
            if abs(n - .003) > 1e-6:
                continue
            for o in build.OPENINGS[key]:
                (a, b), (c, d) = o['u'], o['z']
                assert not (a < u < b and c < z < d), (key, o['kind'], u, z)


def test_every_window_and_door_has_glass_set_back_in_its_reveal():
    for key, face in FACES.items():
        for o in glazed(key):
            (a, b), (c, d) = o['u'], o['z']
            found = [t for t in tris('glass') if all(a - 1e-6 <= local(face, p)[0] <= b + 1e-6 and c - 1e-6 <= p[2] <= d + 1e-6
                                                     and -build.WALL < local(face, p)[1] < -.02 for p in t)]
            assert found, (key, o['kind'], o['u'])


def test_round_heads_rise_to_their_crowns():
    arched = [o for key in ('front', 'west') for o in build.OPENINGS[key] if 'arch' in o]
    assert len(arched) == 6 + 3
    for o in arched:
        pts, _ = build.arc(o)
        spring, rise = o['arch']
        assert abs(rise - (o['u'][1] - o['u'][0]) / 2) < 1e-6, 'semicircular heads'
        assert abs(pts[0][1] - spring) < 1e-6 and abs(pts[-1][1] - spring) < 1e-6
        assert abs(max(z for _, z in pts) - (spring + rise)) < 1e-6
        assert o['z'][1] > spring + rise, 'the opening reaches past the crown'


def test_upper_windows_pair_single_single_pair_symmetrical():
    centres = [(a + b) / 2 for a, b in build.UPPER]
    assert all(abs(c + d - build.WIDTH) < 1e-6 for c, d in zip(centres, reversed(centres)))
    gaps = [round(b - a, 3) for a, b in pairwise(centres)]
    assert gaps[0] == gaps[-1] < gaps[1] == gaps[-2], gaps


def test_cream_bands_follow_the_measured_heights():
    """Cream on the lane wall and the upper front lies only in the measured bands."""
    for key in ('west', 'front'):
        face = FACES[key]
        for t in tris('cream'):
            if not all(abs(local(face, p)[1]) < 1e-6 for p in t):
                continue
            z = centroid(t)[2]
            assert build.band(z), (key, z)
    lows = [b for b in build.BANDS if b[1] < build.SHOP_TOP]
    gaps = [round(b[0] - a[0], 2) for a, b in pairwise(lows)]
    assert all(.75 <= g <= .81 for g in gaps[:3]), gaps
    assert all(b[1] - b[0] <= 3 * build.COURSE + .005 for b in build.BANDS), 'bands are at most three courses deep'


def test_the_party_wall_is_plain_brick():
    assert not build.OPENINGS['east']
    face = FACES['east']
    on_wall = [t for t in tris('cream') if all(abs(local(face, p)[1]) < 1e-6 and local(face, p)[0] > -1e-6 for p in t)]
    assert not on_wall, 'only the banded corner pier, proud of the front, shows cream in this plane'


def test_roof_stands_inside_the_parapet_and_is_steeper_outside():
    faces = build.roof_faces()
    for pts in faces.values():
        for x, y, z in pts:
            assert build.I0 - 1e-9 <= x <= build.I1 + 1e-9 and build.J0 - 1e-9 <= y <= build.J1 + 1e-9
            assert build.EAVE - 1e-9 <= z <= build.RIDGE + 1e-9
        n, _ = build.plane(pts)
        assert n[2] > 0, 'every slope faces up'
    rise = build.RIDGE - build.EAVE
    outer, inner = rise / (build.RC - build.WALL), rise / (build.RANGE - build.RC)
    assert outer > inner * 1.4
    assert build.RIDGE < build.COPING + 1.0, 'the ridge stays low behind the parapet'
    roofing = [p for t in tris('roofing') for p in t]
    assert max(p[2] for p in roofing) <= build.RIDGE + 1e-6


def test_lane_wall_plain_toward_the_street():
    first = min(y - .475 for y in build.WEST_GROUND + build.WEST_UPPER)
    assert first > 9.2
    assert build.CHIMNEY[2] > first - 4 and build.CHIMNEY[3] < first


def test_entrances():
    doors = build.entrances()
    assert sorted(d['kind'] for d in doors) == ['back door', 'back door', 'shop door', 'shop doors']
    assert all(d['rise_m'] == build.GROUND for d in doors)
    assert all(d['clear_width_m'] >= .9 for d in doors)
    street = [d for d in doors if d['facade'] == 'street']
    assert all(0 < d['centre_xy_m'][1] <= 1.5 for d in street), 'street doors stand at the back of their recesses'


def test_frieze_is_closed_over_every_pier():
    """Street-facing stone fills the frieze band across the whole front, piers included."""
    covered = []
    for t in tris('stone'):
        ys = {round(p[1], 6) for p in t}
        zs = [p[2] for p in t]
        if len(ys) == 1 and min(zs) <= build.FRIEZE[0] + 1e-6 and max(zs) >= build.FRIEZE[1] - 1e-6 and -.40 <= ys.pop() <= 0.0:
            covered.append((min(p[0] for p in t), max(p[0] for p in t)))
    x = 0.0
    for a, b in sorted(covered):
        if a > x + 1e-6:
            break
        x = max(x, b)
    assert x >= build.WIDTH - 1e-6, f'the frieze is open from x = {x}'


def test_chimney_has_an_open_lined_flue():
    fx0, fx1, fy0, fy1 = build.FLUE
    top = build.CHIMNEY[4] + .50
    lining = [p for t in tris('brick_dark') for p in t if fx0 - 1e-6 <= p[0] <= fx1 + 1e-6 and fy0 - 1e-6 <= p[1] <= fy1 + 1e-6 and p[2] > build.CORNICE[-1][1]]
    assert abs(min(p[2] for p in lining) - (top - build.FLUE_DEPTH)) < 1e-6
    over = [t for role in ('stone', 'brick') for t in tris(role)
            if all(fx0 + 1e-6 < p[0] < fx1 - 1e-6 and fy0 + 1e-6 < p[1] < fy1 - 1e-6 for p in t) and min(p[2] for p in t) > top - build.FLUE_DEPTH]
    assert not over, 'nothing closes the flue'


def test_nothing_crosses_the_party_wall():
    for role, faces in CLAY.triangles.items():
        reach = max(p[0] for face in faces for p in face[:3])
        assert reach <= build.WIDTH + (.004 if role == 'mortar' else 1e-6), (role, reach)


def test_the_partition_never_shares_a_face_with_the_lobby_return():
    """The lobby's west return is the partition below the shop head; the partition proper
    starts above it, so no interior face lies on the return's west face."""
    x = build.PARTITION[0]
    _, _, depth = build.LOBBY
    for t in CLAY.triangles['interior']:
        pts = t[:3]
        if all(abs(p[0] - x) < 1e-6 for p in pts) and all(p[1] <= depth + 1e-6 for p in pts):
            assert min(p[2] for p in pts) >= build.HEAD - 1e-6, pts
