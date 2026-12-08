"""Deterministic checks on the Vancouver Special generator. Run: pytest tools/catalogue_vancouver_special_pilot"""
import hashlib
import importlib.util
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('vancouver_special_build', HERE / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

IDENTITY = {'archetype_id': build.ARCHETYPE, 'variant_id': build.VARIANT}
CLAY = build.build()
DATA = CLAY.glb(build.PALETTE, IDENTITY)
DOCUMENT = json.loads(DATA[20:20 + struct.unpack('<I', DATA[12:16])[0]])
FACES = {'front_ground': build.FRONT_G, 'front_upper': build.FRONT_G, 'bay': build.FRONT_U, 'east': build.EAST, 'back': build.BACK, 'west': build.WEST}


def tris(role):
    return [face[:3] for face in CLAY.triangles.get(role, [])]


def local(face, p):
    """A point in a face's own frame: (u along, n outward, z)."""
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
    assert 'CLAY_GLASS' in [m['name'] for m in DOCUMENT['materials']]


def test_nothing_below_grade_and_the_recorded_envelope():
    lo, hi = CLAY.bounds()
    assert abs(lo[2]) < 1e-9 and hi[2] < 8.5
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    native = record['native_dimensions_m']
    assert abs(hi[0] - lo[0] - native['width']) < 1e-3 and abs(hi[1] - lo[1] - native['depth']) < 1e-3 and abs(hi[2] - native['height']) < 1e-3


def test_the_roof_is_one_shallow_gable_over_the_middle():
    """Over every plan point under the roof there is exactly one roofing face, at the height
    of a 2.2 in 12 plane rising from the side eaves to a ridge over the middle."""
    assert abs(build.PITCH - 2.2 / 12) < 1e-12
    sheet = [t for t in tris('roofing') if max(abs(p[0] - build.WIDTH / 2) for p in t) > .2]   # leave out the ridge cap
    for i in range(1, 24):
        for j in range(1, 24):
            x = build.X_WEST + (build.X_EAST - build.X_WEST) * (i + .37) / 24.7
            y = build.Y_FRONT + (build.Y_BACK - build.Y_FRONT) * (j + .41) / 24.7
            if abs(x - build.WIDTH / 2) < .25:
                continue
            over = []
            for a, b, c in sheet:
                d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
                if abs(d) < 1e-12:
                    continue
                u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d
                v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d
                if u >= -1e-9 and v >= -1e-9 and u + v <= 1 + 1e-9:
                    over.append(u * a[2] + v * b[2] + (1 - u - v) * c[2])
            assert len(over) == 1, (x, y, over)
            assert abs(over[0] - build.roof_top(x)) < 1e-6
    assert abs(build.RIDGE_Z - (build.EAVE_TOP + (build.WIDTH / 2 + build.OVERHANG) * build.PITCH)) < 1e-9


def test_shingle_lines_lie_on_the_roof():
    for t in tris('shingle_line'):
        for x, y, z in t:
            assert build.Y_FRONT <= y <= build.Y_BACK
            assert abs(z - build.roof_top(x) - .006) < 1e-6, (x, y, z)


def test_only_the_west_bay_stands_forward_and_the_balcony_runs_from_it_to_the_corner():
    """Regression for v004, whose whole upper front stood 0.3 m forward of the brick."""
    assert abs(build.FRONT_U.o[1] + build.CANTILEVER) < 1e-9 and build.CANTILEVER > 0
    stucco = [p for t in tris('stucco') for p in t]
    forward = [p for p in stucco if p[1] < -1e-6 and p[2] > build.SOFFIT + 1e-6 and abs(p[1] + build.CANTILEVER) < 1e-6]
    assert forward and max(p[0] for p in forward) <= build.BAY + 1e-6, 'only the bay stands on the forward plane'
    east_corner = [p for p in stucco if abs(p[0] - build.WIDTH) < 1e-6 and build.DECK + 1e-6 < p[2] < build.PLATE]
    assert min(p[1] for p in east_corner) >= -1e-6, 'the east corner of the upper storey stands on the brick plane'
    ret = [t for t in tris('stucco') if all(abs(p[0] - build.BAY) < 1e-6 for p in t) and all(-build.CANTILEVER - 1e-6 <= p[1] <= 1e-6 for p in t)]
    assert ret and max(p[2] for t in ret for p in t) > build.PLATE, 'the bay has a closed return up to the rake'
    brick = [p for t in tris('brick') for p in t]
    assert min(p[1] for p in brick) >= -.06 - 1e-9, 'only the rowlock sills stand proud of the brick'
    x0, x1, depth = build.BALCONY
    deck = [p for t in tris('deck') for p in t]
    assert min(p[1] for p in deck) == -depth and max(p[1] for p in deck) == 0.0
    assert min(p[0] for p in deck) == x0 == build.BAY and max(p[0] for p in deck) == x1 == build.WIDTH
    slider = build.OPENINGS['front_upper'][1]
    assert slider['kind'] == 'slider' and x0 < slider['u'][0] and slider['u'][1] < x1 and slider['z'][0] == build.FLOOR2 > build.DECK
    window = build.OPENINGS['bay'][0]
    a, b = window['u']
    m0, m1 = window['mullions']
    assert m0 - a < m1 - m0 and b - m1 < m1 - m0, 'the bay window is three lights: narrow, wide, narrow'


def test_brick_has_bed_and_head_joints():
    joints = tris('mortar')
    tall = [t for t in joints if max(p[2] for p in t) - min(p[2] for p in t) > .05]
    assert len(tall) > 1000, 'head joints between the bed joints'


def test_no_room_surface_stands_inside_a_window_or_door_opening():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            (a, b), (c, d) = o['u'], o['z']
            for t in tris('interior') + tris('floor'):
                u, n, z = local(face, centroid(t))
                assert not (a + 1e-6 < u < b - 1e-6 and c + 1e-6 < z < d - 1e-6 and -build.WALL + 1e-6 < n < 1e-6), (key, o['kind'], t)


def test_mortar_joints_never_cross_an_opening():
    assert tris('mortar')
    for t in tris('mortar'):
        u, n, z = local(build.FRONT_G, centroid(t))
        assert abs(n - .003) < 1e-6 or abs(n - .043) < 1e-6
        for o in build.OPENINGS['front_ground']:
            (a, b), (c, d) = o['u'], o['z']
            assert not (a < u < b and c < z < d), o['kind']


def test_every_opening_has_glass_set_back_in_its_reveal():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            (a, b), (c, d) = o['u'], o['z']
            found = [t for t in tris('glass') if all(a - 1e-6 <= local(face, p)[0] <= b + 1e-6 and c - 1e-6 <= p[2] <= d + 1e-6
                                                     and -build.WALL < local(face, p)[1] < -.02 for p in t)]
            assert found, (key, o['kind'])


def test_every_stair_has_equal_risers_from_its_landing_to_grade():
    top = build.FLOOR1 - .02
    assert abs(top - (build.STEPS + 1) * build.RISE) < 1e-9, 'four steps below the landing make five equal risers to grade'
    assert .15 <= build.RISE <= .18 and build.TREAD >= .28
    heights = sorted({round(max(p[2] for p in t), 6) for t in tris('concrete')})
    for k in range(1, build.STEPS + 1):
        assert round(top - k * build.RISE, 6) in heights


def test_guards_are_tall_enough_and_follow_the_stairs():
    rails = [p for t in tris('rail') for p in t]
    assert abs(max(p[2] for p in rails) - (build.DECK + build.RAIL)) < 1e-6
    assert build.RAIL >= 1.07 and build.LOW_RAIL >= .9
    landing = [p for p in rails if p[1] < -build.LANDING[2] + .1 and build.LANDING[0] < p[0] < build.LANDING[1] and p[2] < 2.5]
    assert abs(max(p[2] for p in landing) - (build.FLOOR1 - .02 + build.LOW_RAIL)) < 1e-6


def test_downpipes_reach_their_gutters_and_the_ground():
    pipes = [t for t in tris('gutter') if all(abs(p[1] - .20) < .05 or abs(p[1] - (build.DEPTH - .20)) < .05 for p in t)]
    assert min(p[2] for t in pipes for p in t) <= .05
    assert abs(max(p[2] for t in pipes for p in t) - (build.EAVE_TOP - .25)) < 1e-6
    gutters = [p for t in tris('gutter') for p in t if p[1] < 0 and p[2] > build.PLATE]
    assert abs(min(p[2] for p in gutters) - (build.EAVE_TOP - .25)) < 1e-6


def test_entrances_are_a_front_door_a_side_door_and_a_back_door():
    doors = {door['kind']: door for door in build.entrances()}
    assert set(doors) == {'front door', 'side door', 'back door'}
    assert all(door['clear_width_m'] >= .80 for door in doors.values()), doors
    assert all(abs(door['rise_m'] - (build.FLOOR1 + .005)) < 1e-9 for door in doors.values())
    front = build.OPENINGS['front_ground'][1]
    assert front['kind'] == 'entry' and front['leaf'][0] > front['u'][0] and front['leaf'][1] < front['u'][1], 'sidelights both sides of the leaf'
    assert build.LANDING[0] < front['u'][0] and front['u'][1] <= build.LANDING[1], 'the landing spans the whole entrance'
