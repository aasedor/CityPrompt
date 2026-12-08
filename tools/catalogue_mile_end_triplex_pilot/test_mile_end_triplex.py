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
            if abs(n - build.JOINT) > 1e-6:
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
    ledge = [p for t in tris('ledge') for p in t]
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
    corner = [p for t in decks for p in t if p[0] >= cx - 1e-6 and p[1] < cs + 1]
    assert min(p[1] for p in corner) == -build.SLAB_OUT and max(p[0] for p in corner) == build.WIDTH + build.SLAB_OUT
    assert max(p[1] for p in corner) == cs
    rails = [p for t in tris('rail') for p in t]
    assert abs(max(p[2] for p in rails) - (build.FL2 + build.RAIL)) < 1e-6 and build.RAIL >= 1.07


def test_the_mural_sits_on_the_middle_wall_with_its_figure_inside_the_frame():
    x0, x1, z0, z1 = build.MURAL
    assert build.LEFT_BAY[1] < x0 and x1 < build.CORNER[0]
    assert build.FL1 < z0 and z1 < build.CEILING
    frame_n, field_n, figure_n, detail_n = build.MURAL_LAYERS
    assert min(field_n - frame_n, figure_n - field_n, detail_n - figure_n) >= .01 - 1e-9, 'each layer stands at least 10 mm proud of the one behind'
    figure = [p for t in tris('tile_blue') for p in t if abs(p[1] + figure_n) < 1e-6]
    assert figure and all(x0 < p[0] < x1 and z0 < p[2] < z1 for p in figure)
    field = [p for t in tris('tile') for p in t if abs(p[1] + field_n) < 1e-6 and x0 < p[0] < x1]
    apex = max(p[2] for p in field if abs(p[0] - (x0 + x1) / 2) < .05)
    spring = max(p[2] for p in field if abs(p[0] - x0 - .16) < 1e-6)
    assert apex > spring + .4, 'the field rises to an arch'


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
    assert doors['residential door']['centre_xy_m'][0] == build.WIDTH - build.SIDE_BAY[2]
    assert all(door['rise_m'] == build.GROUND for door in doors.values())


def test_the_corner_room_glass_turns_the_corner_behind_the_side_rail():
    cx, cd, cs = build.CORNER
    assert 1.4 <= build.GLAZED_FROM - cx <= 1.6, 'tile panel about 1.5 m'
    front = [p for t in tris('glass') for p in t if abs(p[1] - cd) < .05 and cx < p[0] < build.WIDTH and build.FL2 < p[2] < build.CEILING]
    assert min(p[0] for p in front) < build.GLAZED_FROM + .1 and max(p[0] for p in front) > build.GX - .1
    side = [p for t in tris('glass') for p in t if abs(p[0] - build.GX) < .05 and build.FL2 < p[2] < build.CEILING]
    assert min(p[1] for p in side) < cd + .1 and max(p[1] for p in side) > cs - .1
    assert build.ROOM_IN <= .75, 'only a short brick end wall closes the loggia on the side street'
    assert build.WIDTH + build.SLAB_OUT - build.GX < 1.0, 'the side glass stands close behind the side rail'


def test_the_side_street_has_three_window_bays_then_a_recessed_bay():
    y0, y1, depth = build.SIDE_BAY
    assert len(build.SIDE_COLUMNS) == 3 and max(build.SIDE_COLUMNS) + .5 < y0 - .5
    assert build.DEPTH - y1 >= .4, 'an end pier'
    for fl in (build.FL1, build.FL2):
        deck = [t for t in tris('deck') if all(abs(p[2] - fl) < 1e-9 and y0 - 1e-6 <= p[1] <= y1 + 1e-6 and p[0] >= build.WIDTH - depth - 1e-6 for p in t)]
        assert deck, fl
        guard = [p for t in tris('rail') for p in t if build.WIDTH - .1 < p[0] < build.WIDTH and y0 < p[1] < y1]
        assert abs(max(p[2] for p in guard if p[2] < fl + 2) - (fl + build.RAIL)) < 1e-6 or max(p[2] for p in guard) >= fl + build.RAIL
    entry = [t for t in tris('concrete') if all(abs(p[2] - build.GROUND) < 1e-9 and y0 - 1e-6 <= p[1] <= y1 + 1e-6 and p[0] >= build.WIDTH - depth - 1e-6 for p in t)]
    assert entry, 'the recessed entry floor'
    back_glass = [t for t in tris('glass') if all(build.WIDTH - depth - build.WALL < p[0] < build.WIDTH - depth and y0 < p[1] < y1 for p in t)]
    assert len({round(min(p[2] for p in t)) for t in back_glass}) == 3, 'a door at the back on every floor'


def test_room_faces_never_reach_an_outside_reveal():
    for key, face in (('front', build.FRONT), ('east', build.EAST)):
        voids = [o for o in build.OPENINGS[key] if o['kind'] == 'void']
        for t in tris('interior'):
            for p in t:
                u, n, z = local(face, p)
                if -build.WALL - 1e-6 <= n <= 1e-6:
                    for o in voids:
                        (a, b), (c, d) = o['u'], o['z']
                        assert not (c < z < d and min(abs(u - a), abs(u - b)) < 1e-6), (key, p)


def test_partitions_meet_the_side_wall_between_openings():
    for x0, x1, y0, y1, level in build.PARTITIONS:
        if x1 < build.WIDTH - build.WALL - 1e-6:
            continue
        floors = (build.GROUND,) if level == 'ground' else (build.FL1, build.FL2)
        for o in build.OPENINGS['east']:
            (a, b), (c, d) = o['u'], o['z']
            if any(c <= fl + 1 <= d or fl <= c <= fl + 3 for fl in floors) and o['kind'] != 'void':
                assert y1 <= a or y0 >= b, (y0, y1, o['u'])


def test_the_roof_slab_is_thin_and_stands_a_little_proud():
    assert abs(build.EDGE - build.CEILING - .30) < 1e-9
    assert .05 <= build.FASCIA_OUT < build.SLAB_OUT
    edge = [p for t in tris('concrete') for p in t if build.CEILING - 1e-6 <= p[2] <= build.EDGE + 1e-6 and 1 < p[0] < 8]
    assert abs(min(p[1] for p in edge) + build.FASCIA_OUT) < 1e-6
    corner = [p for t in tris('concrete') for p in t if build.CEILING - 1e-6 <= p[2] <= build.EDGE + 1e-6 and p[0] > build.WIDTH + .1]
    assert abs(min(p[1] for p in corner) + build.SLAB_OUT) < 1e-6 and abs(max(p[0] for p in corner) - build.WIDTH - build.SLAB_OUT) < 1e-6


def test_parapets_and_reveals_carry_bed_joints():
    s = build.SETBACK
    outer = [tr for tr in tris('mortar') if all(abs(p[1] - (s - build.JOINT)) < 1e-6 and p[2] > build.ROOF for p in tr)]
    assert len(outer) >= 2 * int((build.PARAPET - build.ROOF) / build.COURSE)
    cx = build.CORNER[0]
    loggia_end = [tr for tr in tris('mortar') if all(abs(p[0] - cx - build.JOINT) < 1e-6 for p in tr)]
    assert loggia_end, 'the corner loggia west end'
    window = next(o for o in build.OPENINGS['east'] if o['kind'] == 'window')
    reveal = [tr for tr in tris('mortar') if all(abs(p[1] - window['u'][0] - build.JOINT) < 1e-6 and build.WIDTH - build.WALL - 1e-6 <= p[0] <= build.WIDTH + 1e-6 for p in tr)]
    assert reveal, 'a window reveal'
