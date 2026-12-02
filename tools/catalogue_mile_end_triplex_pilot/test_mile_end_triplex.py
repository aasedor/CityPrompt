"""Deterministic checks on the Mile End triplex generator. Run: pytest tools/catalogue_mile_end_triplex_pilot"""
import hashlib
import importlib.util
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('mile_end_build', HERE / 'build.py')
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
    assert abs(lo[2]) < 1e-9 and hi[2] < 14.0
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    native = record['native_dimensions_m']
    assert abs(hi[0] - lo[0] - native['width']) < 1e-3 and abs(hi[1] - lo[1] - native['depth']) < 1e-3 and abs(hi[2] - native['height']) < 1e-3


def test_no_room_surface_stands_inside_a_window_or_door_opening():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            if o['kind'] == 'void':
                continue
            (a, b), (c, d) = o['u'], o['z']
            for t in tris('interior') + tris('floor'):
                u, n, z = local(face, centroid(t))
                assert not (a + 1e-6 < u < b - 1e-6 and c + 1e-6 < z < d - 1e-6 and -build.WALL + 1e-6 < n < 1e-6), (key, o['kind'], t)


def test_mortar_joints_never_cross_an_opening_and_the_brick_has_head_joints():
    for key in ('front', 'east'):
        face = FACES[key]
        for t in tris('mortar'):
            u, n, z = local(face, centroid(t))
            if abs(n - .003) > 1e-6:
                continue
            for o in build.OPENINGS[key]:
                (a, b), (c, d) = o['u'], o['z']
                assert not (a < u < b and c < z < d), (key, o['kind'])
    tall = [t for t in tris('mortar') if max(p[2] for p in t) - min(p[2] for p in t) > .05]
    assert len(tall) > 1000, 'head joints between the bed joints'


def test_every_window_and_door_has_glass_set_back_in_its_reveal():
    for key, face in FACES.items():
        for o in build.OPENINGS[key]:
            if o['kind'] == 'void':
                continue
            (a, b), (c, d) = o['u'], o['z']
            found = [t for t in tris('glass') if all(a - 1e-6 <= local(face, p)[0] <= b + 1e-6 and c - 1e-6 <= p[2] <= d + 1e-6
                                                     and -build.WALL < local(face, p)[1] < -.02 for p in t)]
            assert found, (key, o['kind'], o['u'])


def test_the_parapet_stands_back_behind_a_tiled_ledge_on_three_sides():
    s = build.SETBACK
    ledge = [p for t in tris('tile') for p in t if p[2] > build.CEILING]
    assert min(p[2] for p in ledge) == build.EDGE and max(p[2] for p in ledge) == build.ROOF
    for p in ledge:
        inset = min(p[0], build.WIDTH - p[0], p[1])
        assert abs(p[2] - (build.EDGE + (build.ROOF - build.EDGE) * inset / s)) < 1e-6 or inset > s - 1e-6, p
    parapet = [p for t in tris('brick') for p in t if p[2] > build.ROOF + 1e-6]
    front = [p for p in parapet if p[1] < build.DEPTH - .3]
    assert min(p[1] for p in front) == s, 'set back from the front'
    assert min(p[0] for p in front) == s and max(p[0] for p in front) == build.WIDTH - s, 'set back from both sides'
    assert max(p[1] for p in parapet) == build.DEPTH, 'the back parapet stands on the wall line'


def test_loggias_have_decks_rails_and_glass_behind():
    l0, l1, ld = build.LEFT_BAY
    decks = tris('deck')
    assert any(all(l0 - 1e-6 <= p[0] <= l1 + 1e-6 and 0 <= p[1] <= ld + 1e-6 for p in t) for t in decks)
    cx, _, cs = build.CORNER
    corner = [p for t in decks for p in t if p[0] >= cx - 1e-6]
    assert min(p[1] for p in corner) == -build.SLAB_OUT and max(p[0] for p in corner) == build.WIDTH + build.SLAB_OUT
    assert max(p[1] for p in corner) == cs
    rails = [p for t in tris('rail') for p in t]
    assert abs(max(p[2] for p in rails) - (build.FL2 + build.RAIL)) < 1e-6 and build.RAIL >= 1.07


def test_the_mural_sits_on_the_middle_wall_with_its_figure_inside_the_frame():
    x0, x1, z0, z1 = build.MURAL
    assert build.LEFT_BAY[1] < x0 and x1 < build.CORNER[0]
    assert build.FL1 < z0 and z1 < build.CEILING
    figure = [p for t in tris('tile_blue') for p in t if abs(p[1] + .056) < 1e-6]
    assert figure and all(x0 < p[0] < x1 and z0 < p[2] < z1 for p in figure)


def test_a_tile_panel_under_every_side_window():
    for c in build.SIDE_COLUMNS:
        for fl in (build.FL1, build.FL2):
            panel = [t for t in tris('tile') if all(abs(p[0] - build.WIDTH - .02) < 1e-6 and c - .51 < p[1] < c + .51 for p in t)
                     and all(fl + build.PANEL[0] - 1e-6 <= p[2] <= fl + build.PANEL[1] + 1e-6 for p in t)]
            assert panel, (c, fl)


def test_the_stair_house_stands_on_the_roof_inside_the_parapet():
    x0, x1, y0, y1, top = build.STAIR_HOUSE
    s = build.SETBACK + .25
    assert s < x0 and x1 < build.WIDTH - s and s < y0 and y1 < build.DEPTH - .25
    assert top - build.ROOF > 2.1


def test_entrances():
    doors = {door['kind']: door for door in build.entrances()}
    assert set(doors) == {'cultural centre doors', 'cafe doors', 'residential door', 'back door'}
    assert all(door['clear_width_m'] >= .85 for door in doors.values())
    assert all(door['rise_m'] == build.GROUND for door in doors.values())
