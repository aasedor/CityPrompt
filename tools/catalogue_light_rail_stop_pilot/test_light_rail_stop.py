"""Deterministic checks on the light rail stop generator. Run: pytest tools/catalogue_light_rail_stop_pilot"""
import hashlib
import importlib.util
import json
import math
import struct
from itertools import pairwise
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('light_rail_stop_build', HERE / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

IDENTITY = {'archetype_id': build.ARCHETYPE, 'variant_id': build.VARIANT}
CLAY = build.build()
DATA = CLAY.glb(build.PALETTE, IDENTITY)
DOCUMENT = json.loads(DATA[20:20 + struct.unpack('<I', DATA[12:16])[0]])


def tris(role):
    return [face[:3] for face in CLAY.triangles.get(role, [])]


def points(role):
    return [p for t in tris(role) for p in t]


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
    assert abs(lo[2]) < 1e-9 and hi[2] < 4.0
    assert abs(lo[0]) < 1e-9 and abs(hi[0] - build.LENGTH) < 1e-9 and abs(lo[1]) < 1e-9 and abs(hi[1] - build.DEPTH) < 1e-9
    record = json.loads((HERE / 'candidate.json').read_text(encoding='utf-8'))
    native = record['native_dimensions_m']
    assert abs(hi[0] - lo[0] - native['width']) < 1e-3 and abs(hi[1] - lo[1] - native['depth']) < 1e-3 and abs(hi[2] - native['height']) < 1e-3


def test_platform_is_level_between_gentle_ramps():
    assert build.PLATFORM / build.RAMP <= 1 / 12 + 1e-9
    top = [p for t in tris('paving') + tris('tactile') for p in t]
    for x, _, z in top:
        assert z <= build.platform_height(x) + .0061, (x, z)
    level = [z for x, _, z in top if build.RAMP - 1e-6 <= x <= build.LENGTH - build.RAMP + 1e-6]
    assert level and min(level) >= build.PLATFORM - 1e-9


def test_tactile_strips_run_along_both_edges():
    ys = sorted({round(p[1], 3) for p in points('tactile')})
    assert ys[0] == build.TACTILE[0] and ys[-1] == round(build.DEPTH - build.TACTILE[0], 3)
    xs = [p[0] for p in points('tactile')]
    assert min(xs) < 1e-6 and max(xs) > build.LENGTH - 1e-6, 'the strips run down the ramps'


def test_canopy_is_a_stadium_on_the_vault():
    length, width = build.C1 - build.C0, 2 * build.R
    glass = points('glass')
    canopy = [p for p in glass if p[2] > build.PLATFORM + build.EDGE_H - .05]   # not the windscreens below
    xs, ys = [p[0] for p in canopy], [p[1] for p in canopy]
    assert abs(max(xs) - min(xs) - (length - 2 * build.RING_W)) < .02 and abs(max(ys) - min(ys) - (width - 2 * build.RING_W)) < .02
    assert abs(length / width - 4.3) < .02, 'the roof view gives the same length-to-width ratio'
    for x, y, z in canopy:
        assert abs(z - build.gz(y)) < 1e-6
        if abs(y - build.CY) > 1e-6:
            dx = max(build.X(build.R) - x, x - build.X(length - build.R), 0)
            assert math.hypot(dx, y - build.CY) <= build.R - build.RING_W + 1e-6
    assert abs(build.gz(build.CY) - build.PLATFORM - build.CROWN_H) < 1e-9
    assert abs(build.gz(build.CY + build.R) - build.PLATFORM - build.EDGE_H) < 1e-9


def test_columns_are_symmetrical_and_carry_the_beam():
    middle = (build.C1 - build.C0) / 2
    assert all(abs(a + b - 2 * middle) < 1e-9 for a, b in zip(build.COLUMNS, reversed(build.COLUMNS)))
    gaps = [round(b - a, 3) for a, b in pairwise(build.COLUMNS)]
    assert gaps[2] == max(gaps), 'the wide bay is the middle one, over the bench'
    for u in build.COLUMNS:
        x = build.X(u)
        shafts = [t for t in tris('steel') if all(abs(p[0] - x) <= build.COLUMN_W / 2 + 1e-6 and abs(p[1] - build.YC) <= build.COLUMN_W / 2 + 1e-6 for p in t)]
        assert max(p[2] for t in shafts for p in t) == build.PLATFORM + build.BEAM[0]
        assert len({round(p[0], 4) for t in shafts for p in t}) > 8, 'a round tube, not a box'


def test_ribs_are_evenly_spaced_on_the_beam_and_a_spine_runs_tip_to_tip():
    gaps = [b - a for a, b in pairwise(build.RIBS)]
    assert len(build.RIBS) == 7 and max(gaps) - min(gaps) < 1e-3 and 2.3 <= gaps[0] <= 2.45
    beam = [p for t in tris('steel') for p in t if abs(p[2] - (build.PLATFORM + build.BEAM[1])) < 1e-9 and abs(abs(p[1] - build.YC) - .09) < 1e-9]
    assert min(p[0] for p in beam) < build.X(build.RIBS[0]) and max(p[0] for p in beam) > build.X(build.RIBS[-1]), 'the beam carries every rib'
    spine = [p for t in tris('steel') for p in t if abs(abs(p[1] - build.CY) - build.SPINE_W / 2) < 1e-9 and p[2] > build.PLATFORM + 3.3]
    assert abs(min(p[0] for p in spine) - build.X(build.SPINE_END)) < 1e-9 and abs(max(p[0] for p in spine) - build.X(build.C1 - build.C0 - build.SPINE_END)) < 1e-9
    assert build.SPINE_END < build.RING_W, 'the spine ends inside the edge ring at both tips'


def test_ribs_land_on_the_beam_and_stay_under_the_glass():
    for u in build.RIBS:
        x = build.X(u)
        inside = build.R - build.RING_W - 1e-3                    # clear of the edge ring
        rib = [p for t in tris('steel') for p in t if abs(p[0] - x) <= .04 + 1e-6 and abs(p[1] - build.CY) < inside and p[2] > build.PLATFORM + build.BEAM[1] - 1e-6]
        assert rib, u
        assert min(p[2] for p in rib) >= build.PLATFORM + build.BEAM[1] - 1e-6
        assert all(p[2] < build.gz(p[1]) for p in rib)


def test_furniture_stands_on_the_platform_under_the_canopy_and_clear_of_the_columns():
    for role in ('machine', 'timber', 'map'):
        pts = points(role)
        assert min(p[2] for p in pts) >= build.PLATFORM - 1e-9
        for x, y, _ in pts:
            dx = max(build.X(build.R) - x, x - build.X(build.C1 - build.C0 - build.R), 0)
            assert math.hypot(dx, y - build.CY) < build.R, (role, x, y)
    boxes = {'machine': (build.X(build.MACHINE[0]), build.X(build.MACHINE[1]), build.YC - build.MACHINE[2] - .28, build.YC - build.MACHINE[2] + .24),
             'bench': (build.X(build.BENCH[0]), build.X(build.BENCH[1]), build.YC - build.BENCH[2] - .225, build.YC - build.BENCH[2] + .225)}
    for name, (x0, x1, y0, y1) in boxes.items():
        for u in build.COLUMNS:
            x, h = build.X(u), build.COLUMN_W / 2
            assert x + h <= x0 or x - h >= x1 or build.YC - h >= y1 + .05, (name, u)
    assert build.BENCH[0] < build.COLUMNS[3] < build.BENCH[1], 'the bench runs past the column in the wide bay'
    face = build.X(build.COLUMNS[2]) - build.COLUMN_W / 2
    assert 0 < face - build.X(build.MACHINE[1]) <= .02, 'the ticket machine stands against its column'


def test_displays_hang_under_the_beam_above_head_height():
    pts = points('display')
    assert min(p[2] for p in pts) >= build.PLATFORM + 2.5
    assert max(p[2] for p in pts) <= build.PLATFORM + build.BEAM[0]
    assert len({round(p[0], 3) for p in pts}) >= 4



def test_displays_hang_inside_their_bays_clear_of_the_columns():
    for a, b in build.DISPLAYS:
        for u in build.COLUMNS:
            assert u + build.COLUMN_W / 2 <= a or u - build.COLUMN_W / 2 >= b, (a, b, u)
    for a, b in build.DISPLAYS:
        x0, x1 = build.X(a), build.X(b)
        hung = [p for role in ('display', 'amber') for t in tris(role) for p in t if x0 - 1e-6 <= p[0] <= x1 + 1e-6]
        assert max(p[1] for p in hung) < build.SCREEN_Y - .02 - 1e-6, 'clear of the windscreen frames behind'


def test_faces_are_solid_and_set_off_their_carriers():
    """No flat colour lies on another surface: the display text is set back in a bezel,
    and the machine screen, slot and map stand proud of their bodies."""
    yc = build.YC + build.DISPLAY_Y
    amber = points('amber')
    assert amber and min(p[1] for p in amber) >= yc - .06 + .01 - 1e-9 and max(p[1] for p in amber) <= yc + .06 - .01 + 1e-9
    assert len(tris('amber')) % 12 == 0, 'every lit block is a closed box'
    front = build.YC - build.MACHINE[2] - .24
    screen = [p for p in points('screen') if p[2] > build.PLATFORM + 1.2]
    assert min(p[1] for p in screen) <= front - .01
    assert len(tris('map')) == 12 and len(tris('screen')) == 24


def test_screens_run_nearly_to_the_canopy_and_bear_on_the_columns():
    assert build.SCREEN_Z[1] >= 2.8
    assert abs(build.SCREEN_Y - .02 - (build.YC + build.COLUMN_W / 2)) < 1e-9, 'the frames bear on the backs of the columns'


def test_end_screens_are_patterned_and_cross_the_shelter():
    for u in build.END_SCREENS:
        x = build.X(u)
        frame = [p for t in tris('steel') for p in t if abs(p[0] - x) < .03]
        ys = [p[1] for p in frame]
        assert min(ys) <= build.YC - build.END_SCREEN_REACH + 1e-6 and max(ys) >= build.YC
        inlay = [p for p in frame if abs(abs(p[0] - x) - .012) < 1e-6 or abs(abs(p[0] - x) - .004) < 1e-6]
        assert inlay, 'the nested-rectangle pattern'


def test_entrances():
    doors = build.entrances()
    assert sorted(d['kind'] for d in doors) == ['boarding edge', 'ramp', 'ramp']
    for d in doors:
        assert d['clear_width_m'] >= 1.5
        if d['kind'] == 'ramp':
            assert d['threshold_top_m'] == 0.0 and d['rise_m'] == build.PLATFORM
        else:
            assert d['threshold_top_m'] == build.PLATFORM and d['door_height_m'] == build.BEAM[0]
