"""Build the Urban Light Rail Stop, Steel & Glass Shelter, as an RLASM 6.1 architectural-clay GLB.

Exact variant: `urban_light_rail_stop` / `stop_steel_glass_shelter` (variant 0).
The three locked images show one island tram stop between a street and the tracks: a raised
concrete platform with tactile strips along both edges, and on it a long shelter whose
glass canopy is a stadium in plan, gently vaulted across, with a stainless edge ring,
transverse ribs carrying warm LED strips, a lit spine along the middle, and a beam on one
line of slender round stainless columns set toward the street side. Under it: two real-time displays hung from the beam,
a navy ticket machine, a timber bench, a map case, glass windscreens between the columns
on the street side, and patterned end screens. The model is plain constructive geometry
written with the shared `clay_kit`.

    python3 tools/catalogue_light_rail_stop_pilot/build.py --output <new directory> --version <n>

The output directory must not exist: RLASM never overwrites a candidate. The GLB, its
renders and boards are review material and stay outside Git until a person activates them.

Frame: x east along the platform, y north across it, z up, metres. The track-side edge of
the platform is y = 0 (the street view and the oblique look from this side); the street
side is y = DEPTH. Grade is z = 0; the platform top is z = PLATFORM.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from itertools import pairwise
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'catalogue_plus15_concrete_pilot'))
from clay_kit import METHOD, Clay

SLUG = 'light-rail-stop-steel-glass'
ARCHETYPE, VARIANT, INDEX = 'urban_light_rail_stop', 'stop_steel_glass_shelter', 0
TITLE = 'Steel & Glass Shelter'
SOURCE_DIR = 'frontend/public/archetypes/buildings/urban_light_rail_stop'
SOURCES = {'front': f'variant_{INDEX}.png', 'oblique': f'variant_{INDEX}_angle_60.jpg', 'top': f'variant_{INDEX}_angle_90.jpg'}

# ---- measured contract (metres) ------------------------------------------------
LENGTH, DEPTH = 30.00, 4.40      # platform, ramps included
PLATFORM = .30                   # platform top above the road: a low-floor tram's boarding height
RAMP = 3.60                      # 1:12 ramps at both ends
TACTILE = (.40, .90)             # tactile strip from and to, in from each long edge
COPE = .30                       # the lighter coping along the track edge
C0, C1 = 5.75, 24.25             # canopy ends along x: 18.5 m long
CY, R = 2.20, 2.15               # canopy centre line and the radius of its round ends: 4.3 m wide
EDGE_H, CROWN_H = 3.25, 3.45     # glass at the canopy edge and at the crown, above the platform
RING_W, RING_DOWN, RING_UP = .08, .10, .03   # edge ring: width, depth below the glass, upstand above it
SPINE_W, SPINE_D, SPINE_END = .12, .08, .04   # the spine under the crown: width, depth, and its ends 0.04 m in from the tips, inside the ring
YC = CY + R - 1.47               # column line, 1.47 m in from the street-side edge of the canopy
BEAM = (3.05, 3.25)              # beam underside and top, above the platform
COLUMNS = (3.70, 5.80, 7.70, 10.80, 12.70, 14.80)   # along the canopy from its west end; symmetrical, a wide middle bay
RIBS = tuple(round(2.15 + (16.35 - 2.15) * k / 6, 4) for k in range(7))   # seven, evenly spaced along the straight, about 2.37 m apart
COLUMN_W = .11                                     # round stainless tubes, 0.11 m across
DISPLAYS = ((3.95, 5.55), (7.95, 10.55))           # real-time displays hung from the beam, each inside its bay
DISPLAY_Z = (2.66, 3.00)
DISPLAY_Y = -.02                                   # the displays hang a little toward the track, clear of the windscreens
MACHINE = (6.76, 7.63, .30, 1.85)                  # x from, x to, centre in front of the column line, height: against the column at 7.70
BENCH = (8.00, 11.60, .40)                         # x from, x to, centre in front of the column line: its back just clear of them
MAP = (11.72, 12.52)                               # the map case, clear of the column at 12.70
SCREENS = ((5.80, 7.70), (7.70, 10.80), (10.80, 12.70), (2.00, 3.70), (14.80, 16.50))  # glass on the street side
END_SCREENS = (2.00, 16.50)                        # patterned end screens across the shelter, at these x
END_SCREEN_REACH = 1.60                            # how far an end screen runs from the column line toward the track
SCREEN_Z = (.10, 2.85)
ENDS = 32                                          # segments in each round end of the canopy

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b9b5ad', 'module': 'platform concrete'},
    'kerb': {'colour': '#a19d96', 'module': 'platform faces and the track-edge coping'},
    'tactile': {'colour': '#c9a43a', 'module': 'tactile warning strips'},
    'steel': {'colour': '#a9adb0', 'module': 'stainless columns, beam, ribs, ring and frames', 'roughness': .35},
    'led': {'colour': '#fff6dc', 'module': 'LED strips under the ribs', 'roughness': .4},
    'display': {'colour': '#202326', 'module': 'real-time display housings and their dark faces', 'roughness': .5},
    'amber': {'colour': '#e39a2e', 'module': 'the lit lines on the display faces', 'roughness': .4},
    'machine': {'colour': '#283651', 'module': 'ticket machine', 'roughness': .45},
    'screen': {'colour': '#3a5d7c', 'module': 'ticket machine screen and keypad', 'roughness': .3},
    'timber': {'colour': '#9c6b43', 'module': 'bench seat'},
    'map': {'colour': '#e4e0d3', 'module': 'network map'},
    'glass': {'colour': '#3d464f', 'module': 'canopy glass and windscreens', 'alpha': .45, 'roughness': .24, 'transmission': .28},
}


def r6(v):
    return round(v, 6)


def P(x, y, z):
    return (r6(x), r6(y), r6(z))


def gz(y):
    """Height of the canopy glass above grade at y: a shallow vault across the shelter."""
    t = (y - CY) / R
    return PLATFORM + CROWN_H - (CROWN_H - EDGE_H) * t * t


def X(u):
    """x of a point `u` metres along the canopy from its west end."""
    return C0 + u


# ---- platform -------------------------------------------------------------------
def platform_height(x):
    if x <= RAMP:
        return PLATFORM * x / RAMP
    if x >= LENGTH - RAMP:
        return PLATFORM * (LENGTH - x) / RAMP
    return PLATFORM


def platform(clay):
    """The raised platform: a level top between two 1:12 ramps, vertical faces along both
    long edges, a lighter coping along the track edge and tactile strips 6 mm proud along
    both edges, running down the ramps."""
    xs = (0.0, RAMP, LENGTH - RAMP, LENGTH)
    bands = (0.0, COPE, TACTILE[0], TACTILE[1], DEPTH - TACTILE[1], DEPTH - TACTILE[0], DEPTH)
    roles = ('kerb', 'paving', 'tactile', 'paving', 'tactile', 'paving')
    for xa, xb in pairwise(xs):
        za, zb = platform_height(xa), platform_height(xb)
        for (ya, yb), role in zip(pairwise(bands), roles):
            lift = .006 if role == 'tactile' else 0.0
            clay.quad(role, P(xa, ya, za + lift), P(xb, ya, zb + lift), P(xb, yb, zb + lift), P(xa, yb, za + lift), facing=(0, 0, 1))
            if lift:
                for y, f in ((ya, -1), (yb, 1)):
                    clay.quad(role, P(xa, y, za), P(xb, y, zb), P(xb, y, zb + lift), P(xa, y, za + lift), facing=(0, f, 0))
                for x, z, f in ((xa, za, -1), (xb, zb, 1)):
                    if x in (0.0, LENGTH):                                  # the strip's ends where the ramps meet the road
                        clay.quad(role, P(x, ya, z), P(x, yb, z), P(x, yb, z + lift), P(x, ya, z + lift), facing=(f, 0, 0))
    for y, f in ((0.0, -1), (DEPTH, 1)):
        clay.tri('kerb', P(0.0, y, 0.0), P(RAMP, y, 0.0), P(RAMP, y, PLATFORM), facing=(0, f, 0))
        clay.quad('kerb', P(RAMP, y, 0.0), P(LENGTH - RAMP, y, 0.0), P(LENGTH - RAMP, y, PLATFORM), P(RAMP, y, PLATFORM), facing=(0, f, 0))
        clay.tri('kerb', P(LENGTH - RAMP, y, 0.0), P(LENGTH, y, 0.0), P(LENGTH - RAMP, y, PLATFORM), facing=(0, f, 0))


# ---- canopy ---------------------------------------------------------------------
def outline(inset=0.0):
    """The stadium outline of the canopy, inset by `inset`, as (x, y) points running
    anticlockwise from the west end's south tangent point. Each round end has ENDS segments,
    at the same angles for every inset, so outlines at different insets pair point by point."""
    r = R - inset
    west, east = X(R), X(C1 - C0 - R)
    pts = []
    for k in range(ENDS + 1):                     # east end, from south to north
        a = -math.pi / 2 + math.pi * k / ENDS
        pts.append((east + r * math.cos(a), CY + r * math.sin(a)))
    for k in range(ENDS + 1):                     # west end, from north to south
        a = math.pi / 2 + math.pi * k / ENDS
        pts.append((west + r * math.cos(a), CY + r * math.sin(a)))
    return pts


def glass(clay):
    """The canopy glass, inside the edge ring: strips between the rows where the round ends
    turn, split at every rib along the straight; each quad has two edges at constant y, so it
    is planar on the vault."""
    r = R - RING_W
    west, east = X(R), X(C1 - C0 - R)
    inner = [X(u) for u in RIBS]
    rows = [-math.pi / 2 + math.pi * k / ENDS for k in range(ENDS + 1)]
    for a, b in pairwise(rows):
        ya, yb = CY + r * math.sin(a), CY + r * math.sin(b)
        xs_a = [west - r * math.cos(a)] + inner + [east + r * math.cos(a)]
        xs_b = [west - r * math.cos(b)] + inner + [east + r * math.cos(b)]
        for i in range(len(xs_a) - 1):
            clay.quad('glass', P(xs_a[i], ya, gz(ya)), P(xs_a[i + 1], ya, gz(ya)), P(xs_b[i + 1], yb, gz(yb)), P(xs_b[i], yb, gz(yb)), facing=(0, 0, 1))


def ring(clay):
    """The stainless edge ring round the glass: a closed band of rectangular section, its
    top a little proud of the glass, following the vault as it rises toward the round ends'
    middle."""
    outer, inner = outline(0.0), outline(RING_W)
    sections = []
    for (xo, yo), (xi, yi) in zip(outer, inner):
        zo, zi = gz(yo), gz(yi)
        sections.append([P(xo, yo, zo - RING_DOWN), P(xo, yo, zo + RING_UP), P(xi, yi, zi + RING_UP), P(xi, yi, zi - RING_DOWN)])
    clay.loft('steel', sections, loop=True)


def ribs(clay):
    """Transverse ribs under the glass at RIBS, tapering from the beam to the edge ring, each
    with an LED strip under it; a spine under the crown from tip to tip, its ends inside the
    edge ring, with its own LED strip; and the beam on the columns, carrying the ribs."""
    w = .08
    for u in RIBS:
        x = X(u)
        ys = [CY - R + RING_W + (2 * (R - RING_W)) * k / 12 for k in range(13)]
        top = [gz(y) - .012 for y in ys]
        deepest = gz(YC) - .012 - (PLATFORM + BEAM[1])          # the rib's underside lands on the beam
        depth = [deepest * (1 - .45 * abs(y - YC) / (R + abs(CY - YC))) for y in ys]
        for (ya, yb), (ta, tb), (da, db) in zip(pairwise(ys), pairwise(top), pairwise(depth)):
            ring_ = [P(x - w / 2, ya, ta - da), P(x + w / 2, ya, ta - da), P(x + w / 2, ya, ta), P(x - w / 2, ya, ta)]
            ring_b = [P(x - w / 2, yb, tb - db), P(x + w / 2, yb, tb - db), P(x + w / 2, yb, tb), P(x - w / 2, yb, tb)]
            clay.loft('steel', [ring_, ring_b], caps=(ya == ys[0], yb == ys[-1]))
            ring_ = [P(x - .02, ya, ta - da - .015), P(x + .02, ya, ta - da - .015), P(x + .02, ya, ta - da), P(x - .02, ya, ta - da)]
            ring_b = [P(x - .02, yb, tb - db - .015), P(x + .02, yb, tb - db - .015), P(x + .02, yb, tb - db), P(x - .02, yb, tb - db)]
            clay.loft('led', [ring_, ring_b], caps=(ya == ys[0], yb == ys[-1]))
    top, length = gz(CY) - .015, C1 - C0
    clay.box('steel', X(SPINE_END), X(length - SPINE_END), CY - SPINE_W / 2, CY + SPINE_W / 2, top - SPINE_D, top)
    clay.box('led', X(RING_W + .05), X(length - RING_W - .05), CY - .02, CY + .02, top - SPINE_D - .015, top - SPINE_D)
    clay.box('steel', X(RIBS[0]) - .05, X(RIBS[-1]) + .05, YC - .09, YC + .09, PLATFORM + BEAM[0], PLATFORM + BEAM[1])


def columns(clay):
    half = COLUMN_W / 2
    for u in COLUMNS:
        x = X(u)
        clay.cylinder('steel', x, YC, PLATFORM, PLATFORM + BEAM[0], half, steps=16)
        clay.cylinder('steel', x, YC, PLATFORM, PLATFORM + .02, .09, steps=16)               # base plate


# ---- furniture -------------------------------------------------------------------
DISPLAY_TEXT = (((0, .07), (.10, .55), (.80, .96)), ((0, .07), (.10, .42), (.80, .96)))   # two lines of amber blocks: route, destination, minutes


def displays(clay):
    """Two real-time displays hung from the beam on two rods each: a dark housing with a
    bezel round a face set 10 mm back on both sides, the face dark with two lines of amber
    blocks for the text. Every face is its own box, so nothing lies on another surface."""
    z0, z1 = PLATFORM + DISPLAY_Z[0], PLATFORM + DISPLAY_Z[1]
    yc, half, recess, bezel = YC + DISPLAY_Y, .06, .01, (.06, .07)
    for a, b in DISPLAYS:
        x0, x1 = X(a), X(b)
        fx0, fx1, fz0, fz1 = x0 + bezel[0], x1 - bezel[0], z0 + bezel[1], z1 - bezel[1]
        y0, y1 = yc - half, yc + half
        clay.box('display', x0, x1, y0, y1, z0, fz0)                 # bezel, full depth
        clay.box('display', x0, x1, y0, y1, fz1, z1)
        clay.box('display', x0, fx0, y0, y1, fz0, fz1)
        clay.box('display', fx1, x1, y0, y1, fz0, fz1)
        fy0, fy1 = y0 + recess, y1 - recess                         # the face block, set back on both sides
        rows = (fz0 + .035, fz0 + .085, fz1 - .085, fz1 - .035)     # two lines of text
        cuts = [fz0, *rows, fz1]
        for k, (za, zb) in enumerate(pairwise(cuts)):
            if k not in (1, 3):
                clay.box('display', fx0, fx1, fy0, fy1, za, zb)
                continue
            line = DISPLAY_TEXT[0 if k == 3 else 1]
            edges = [0.0]
            for u0, u1 in line:
                edges += [u0, u1]
            edges.append(1.0)
            xs = [fx0 + .04 + (fx1 - fx0 - .08) * e for e in edges]
            xs[0], xs[-1] = fx0, fx1
            for i, (xa, xb) in enumerate(pairwise(xs)):
                if xb - xa > 1e-6:
                    clay.box('amber' if i % 2 else 'display', xa, xb, fy0, fy1, za, zb)
        for x in (x0 + .25, x1 - .25):
            clay.box('steel', x - .015, x + .015, yc - .015, yc + .015, z1, PLATFORM + BEAM[0])


def machine(clay):
    """The ticket machine in front of the column line: a navy body on a steel plinth with
    steel cheeks, a hood, a screen and a keypad panel facing the track side, standing against
    its column."""
    a, b, off, h = MACHINE
    x0, x1, yc = X(a), X(b), YC - off
    y0, y1 = yc - .24, yc + .24
    z = PLATFORM
    clay.box('steel', x0 + .03, x1 - .03, y0 + .03, y1 - .03, z, z + .10)
    clay.box('machine', x0 + .05, x1 - .05, y0, y1, z + .10, z + h - .10)
    for xa, xb in ((x0, x0 + .05), (x1 - .05, x1)):
        clay.box('steel', xa, xb, y0 - .01, y1, z + .10, z + h - .10)
    clay.box('machine', x0, x1, y0 - .04, y1, z + h - .10, z + h)
    clay.box('screen', x0 + .18, x1 - .18, y0 - .015, y0, z + 1.25, z + 1.55)          # the screen, 15 mm proud
    clay.box('screen', x0 + .22, x1 - .22, y0 - .06, y0, z + .95, z + 1.15)
    clay.box('steel', x0 + .30, x1 - .30, y0 - .012, y0, z + .55, z + .65)             # the ticket slot plate, 12 mm proud


def bench(clay):
    """A timber bench of five slats on three steel frames, in front of the column line."""
    a, b, off = BENCH
    x0, x1, yc = X(a), X(b), YC - off
    z = PLATFORM
    for x in (x0 + .25, (x0 + x1) / 2, x1 - .25):
        clay.box('steel', x - .03, x + .03, yc - .18, yc + .18, z, z + .02)
        clay.box('steel', x - .03, x + .03, yc - .03, yc + .03, z + .02, z + .38)
        clay.box('steel', x - .03, x + .03, yc - .21, yc + .21, z + .38, z + .41)
    for k in range(5):
        y = yc - .225 + .09 * k
        clay.box('timber', x0, x1, y + .005, y + .085, z + .41, z + .45)


def map_case(clay):
    """A network map in a steel case on two legs, just in front of the street-side glass."""
    x0, x1 = X(MAP[0]), X(MAP[1])
    y0, y1 = YC - .16, YC - .08
    z = PLATFORM
    for x in (x0 + .03, x1 - .03):
        clay.box('steel', x - .03, x + .03, y0 + .01, y1 - .01, z, z + .45)
    clay.box('steel', x0, x1, y0, y1, z + .45, z + 2.05)
    clay.box('map', x0 + .06, x1 - .06, y0 - .008, y0, z + .55, z + 1.95)               # the map panel, 8 mm proud


def screen_panel(clay, a, b, y, along_x=True, pattern=False):
    """A glass windscreen in a stainless frame from a to b (along x at y, or along y at x=y),
    with three nested rectangles of thin steel bars set through the glass if `pattern`."""
    z0, z1 = PLATFORM + SCREEN_Z[0], PLATFORM + SCREEN_Z[1]
    f = .04

    def box(u0, u1, n0, n1, za, zb):
        if along_x:
            clay.box('steel', u0, u1, y + n0, y + n1, za, zb)
        else:
            clay.box('steel', y + n0, y + n1, u0, u1, za, zb)

    def quad(role, u0, u1, n, za, zb, facing):
        if along_x:
            clay.quad(role, P(u0, y + n, za), P(u1, y + n, za), P(u1, y + n, zb), P(u0, y + n, zb), facing=(0, facing, 0))
        else:
            clay.quad(role, P(y + n, u0, za), P(y + n, u1, za), P(y + n, u1, zb), P(y + n, u0, zb), facing=(facing, 0, 0))
    box(a, a + f, -f / 2, f / 2, PLATFORM, z1)
    box(b - f, b, -f / 2, f / 2, PLATFORM, z1)
    box(a + f, b - f, -f / 2, f / 2, z1 - f, z1)
    box(a + f, b - f, -f / 2, f / 2, z0, z0 + f)
    quad('glass', a + f, b - f, 0.0, z0 + f, z1 - f, -1)
    if pattern:
        for k in range(3):
            m = .18 + .16 * k
            u0, u1, za, zb = a + f + m, b - f - m, z0 + f + m, z1 - f - m
            if u1 - u0 < .1:
                break
            for su0, su1, sza, szb in ((u0, u1, za, za + .012), (u0, u1, zb - .012, zb), (u0, u0 + .012, za, zb), (u1 - .012, u1, za, zb)):
                box(su0, su1, -.012, .004, sza, szb)                   # inlaid: the bars pass through the glass


SCREEN_Y = YC + COLUMN_W / 2 + .02                 # windscreen plane: the frames bear on the backs of the columns


def screens(clay):
    """Windscreens on the street side, their frames fixed to the backs of the columns from
    centre to centre, and the end screens across the shelter meeting them."""
    for a, b in SCREENS:
        screen_panel(clay, X(a), X(b), SCREEN_Y, pattern=(a, b) in ((2.00, 3.70), (14.80, 16.50)))
    for u in END_SCREENS:
        screen_panel(clay, YC - END_SCREEN_REACH, SCREEN_Y - .02, X(u), along_x=False, pattern=True)


def build():
    clay = Clay()
    platform(clay)
    columns(clay)
    ribs(clay)
    ring(clay)
    glass(clay)
    displays(clay)
    machine(clay)
    bench(clay)
    map_case(clay)
    screens(clay)
    return clay


# ---- records -------------------------------------------------------------------------------
def source_lock_for(role):
    path = ROOT / SOURCE_DIR / SOURCES[role]
    data = path.read_bytes()
    lock = {'role': role, 'repo_path': f'{SOURCE_DIR}/{SOURCES[role]}', 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    if data.startswith(b'version https://git-lfs.github.com/spec/v1'):
        fields = dict(line.split(' ', 1) for line in data.decode('ascii').splitlines() if ' ' in line)
        lock.update(bytes=int(fields['size']), sha256=fields['oid'].removeprefix('sha256:'))
    return lock


def source_lock():
    return [source_lock_for(role) for role in SOURCES]


CAMERAS = ('front', 'front_corner', 'aerial', 'top', 'left_side', 'right_side', 'rear', 'rear_side', 'canopy_under', 'machine_close',
           'bench_close', 'end_screen_close', 'ramp_contact', 'canopy_edge_close', 'match_front', 'match_oblique', 'match_top')


def entrances():
    return [
        {'kind': 'ramp', 'facade': 'west end', 'centre_xy_m': [0.0, DEPTH / 2], 'route_direction': [-1, 0], 'clear_width_m': DEPTH,
         'door_height_m': None, 'threshold_top_m': 0.0, 'rise_m': PLATFORM, 'note': f'1:12 ramp, {RAMP} m long, from the road to the platform top'},
        {'kind': 'ramp', 'facade': 'east end', 'centre_xy_m': [LENGTH, DEPTH / 2], 'route_direction': [1, 0], 'clear_width_m': DEPTH,
         'door_height_m': None, 'threshold_top_m': 0.0, 'rise_m': PLATFORM, 'note': f'1:12 ramp, {RAMP} m long, from the road to the platform top'},
        {'kind': 'boarding edge', 'facade': 'track side', 'centre_xy_m': [LENGTH / 2, 0.0], 'route_direction': [0, -1],
         'clear_width_m': round(LENGTH - 2 * RAMP, 2), 'door_height_m': round(BEAM[0], 2), 'threshold_top_m': PLATFORM, 'rise_m': 0.0,
         'note': 'level boarding onto a low-floor tram along the level part of the platform; the canopy beam is the lowest overhead member'},
    ]


def prework(candidate):
    return {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'variant_index': INDEX, 'state': 'prework', 'keeper_claimed': False,
        'runtime_seed_allowed': False, 'sources': source_lock(),
        'gate_a': {'front_oblique_top_coherent': True,
                   'note': 'The street view, oblique and roof view show one shelter: the same stadium-shaped glass canopy on one line of stainless columns, the ticket machine, bench, map case, two displays and patterned end screens, on an island platform between a street and the tracks.'},
        'measurement_contract': {
            'dimensions_m': {'platform': [LENGTH, DEPTH, PLATFORM], 'ramps': RAMP, 'canopy': [C1 - C0, 2 * R], 'canopy_edge_and_crown_above_platform': [EDGE_H, CROWN_H],
                             'beam_above_platform': list(BEAM), 'column_line_from_track_edge': round(YC, 3), 'columns_along_canopy': list(COLUMNS), 'ribs_along_canopy': list(RIBS),
                             'displays': [list(d) for d in DISPLAYS], 'machine': list(MACHINE), 'bench': list(BENCH), 'map': list(MAP)},
            'storeys': 1, 'storey_policy': 'fixed_authored_assembly',
            'scale_basis': ('No image carries a ruler. The street view and the oblique both show people-scale furniture: the ticket machine is taken as 1.85 m high and '
                            '0.87 m wide, the bench seat 0.45 m high. On that scale the street view gives a canopy 18.5 m long and 4.3 m wide, with its edges 3.25 m and '
                            'its crown 3.45 m above the platform, and the column line 1.47 m in from the street-side edge; the roof view gives the same length-to-width '
                            'ratio, 4.3. The platform is the catalogue\'s 30 m long, 4.4 m wide as the roof view shows it against the canopy, and 0.30 m high.'),
            'observations': {
                'front': ['Street view from the track side, low, looking across the platform at the shelter.',
                          'A glass canopy on a line of slender stainless columns toward the back, ribs radiating to its edge with warm light strips under them.',
                          'Two amber real-time displays hang from the beam; a navy ticket machine, a timber bench and a framed network map stand under it; glass screens with an inlaid pattern of nested rectangles close the ends.',
                          'Tactile strips run along both edges of the platform.'],
                'oblique': ['High view from the track side, the tracks in front.',
                            'The canopy is a stadium in plan with a stainless edge ring; the glass is clear with transverse ribs; the street side has glass panels between the columns behind the bench and the map.'],
                'top': ['Plan from above: the canopy covers nearly the whole width of the platform, seven evenly spaced transverse ribs, a spine along the middle to both tips, tactile strips along both edges.']},
            'source_conflicts': [
                ('Scale. The roof view\'s rails would give about 26 pixels to the metre and a canopy about 35 m long; the furniture in the street view gives 50 and 18.5 m. '
                'The roof view\'s own lanes and windows do not agree with its rails either. The furniture in two views governs.'),
                ('Size in the oblique. Fitted alone, the oblique cannot separate size from distance: the built size fits it as well as a canopy '
                 'a fifth or more shorter. The street view governs.'),
                ('Furniture depth. Fitted alone, the street view puts the ticket machine and the bench on or behind the column line; the oblique '
                 'and the roof view show them in front of it, against the columns. Built with the machine\'s back 0.06 m and the bench\'s 0.18 m '
                 'in front of the column line, the machine against its column.'),
                ('Columns. The street view shows five or six uprights at uneven spacing. Built six columns symmetrical about the middle, with a wider middle bay over the bench.'),
                ('Ribs. The roof view shows seven transverse ribs evenly spaced, about 2.4 m apart, independent of the columns, and a spine along the middle to both tips. '
                 'Built so: the beam carries the ribs between the columns.'),
            ],
            'hidden_assumptions': ['The ramps are inferred: the images do not show the platform ends.',
                                   'The display text, the map and the machine\'s branding are flat colour; clay carries no lettering.',
                                   'Rails, the road, the buildings, cars and the traffic light belong to the site and are not modelled.']},
        'roof_contract': {'form': 'stadium-shaped laminated glass canopy, vaulted 0.2 m across, on seven transverse ribs, a central spine and one beam', 'weathering': 'one closed glass surface inside a stainless edge ring'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'LED strips and display text are flat colour, not emissive'},
        'identity_contract': ['island platform with tactile strips along both edges', 'stadium-shaped curved glass canopy with a stainless edge ring and lit ribs',
                              'one line of slender round stainless columns toward the street side', 'two hung real-time displays',
                              'navy ticket machine, timber bench, network map', 'glass windscreens, the end screens patterned with nested rectangles'],
        'programme_contract': {'storeys': 1, 'use': 'tram or light rail stop'},
        'contact_contract': {'base_datum_m': 0.0, 'lowest_geometry_m': 0.0, 'threshold_rise_m': PLATFORM,
                             'ground': 'the platform stands on the road at z = 0 and ramps down to it at both ends; nothing below grade'},
        'camera_roster': list(CAMERAS),
        'mandatory_review_views': [f'{name}.png' for name in CAMERAS if not name.startswith('match_')],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--output', required=True, help='new candidate directory; must not exist')
    parser.add_argument('--version', type=int, default=1)
    args = parser.parse_args()
    out = Path(args.output)
    if out.exists():
        raise SystemExit(f'{out} exists. RLASM never overwrites a candidate; choose a new directory.')
    candidate = f'{SLUG}-clay-v{args.version:03d}'
    clay = build()
    data = clay.glb(PALETTE, {'archetype_id': ARCHETYPE, 'variant_id': VARIANT})
    out.mkdir(parents=True)
    model = out / f'{candidate}.glb'
    model.write_bytes(data)
    lo, hi = clay.bounds()
    counts = clay.triangle_counts()
    report = {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'state': 'build_valid', 'keeper_claimed': False, 'runtime_seed_allowed': False,
        'sources': source_lock(),
        'model': {'file': model.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                  'meshes': len(counts), 'materials': len(counts), 'textures': 0, 'images': 0,
                  'triangles': sum(counts.values()), 'triangles_by_role': counts},
        'native_dimensions_m': {'width': round(hi[0] - lo[0], 4), 'depth': round(hi[1] - lo[1], 4), 'height': round(hi[2] - lo[2], 4)},
        'authoring_bounds_m': {'min': [round(v, 4) for v in lo], 'max': [round(v, 4) for v in hi]},
        'storeys': 1,
        'entrances': {'doors': entrances()},
    }
    (out / 'build-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    (out / 'prework-manifest.json').write_text(json.dumps(prework(candidate), indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'candidate': candidate, 'native_dimensions_m': report['native_dimensions_m'], 'triangles': report['model']['triangles'],
                      'bytes': len(data), 'sha256': report['model']['sha256']}))


if __name__ == '__main__':
    main()
