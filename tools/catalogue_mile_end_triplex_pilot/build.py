"""Build the Mile End Cultural Triplex, Cafe Ground Floor, as an RLASM 6.1 architectural-clay GLB.

Exact variant: `mile_end_cultural_triplex` / `mile_end_cafe_ground` (variant 0). The three
locked images show a three-storey buff-brick corner building: a cultural centre and a
glazed corner cafe at street level, recessed balconies in the west bay, a tall blue-and-
white tile mural of a robed figure in the middle of the front, a corner loggia on both upper
floors wrapping round a glazed corner room, concrete string courses, a tiled ledge at the
roof edge in front of a set-back brick parapet, and a brick stair house on the roof. The
model is plain constructive geometry written with the shared `clay_kit`.

    python3 tools/catalogue_mile_end_triplex_pilot/build.py --output <new directory> --version <n>

The output directory must not exist: RLASM never overwrites a candidate. The GLB, its
renders and boards are review material and stay outside Git until a person activates them.

Frame: x east along the street front, y north from the street toward the back, z up,
metres. The side street runs along the east side (x = WIDTH). Grade is z = 0; the front
face of the brick is y = 0.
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
from clay_kit import METHOD, Clay, cross, sub, unit

SLUG = 'mile-end-cafe-triplex'
ARCHETYPE, VARIANT, INDEX = 'mile_end_cultural_triplex', 'mile_end_cafe_ground', 0
TITLE = 'Cafe Ground Floor'
SOURCE_DIR = 'frontend/public/archetypes/buildings/mile-end-cultural-triplex'
SOURCES = {'front': f'variant_{INDEX}.png', 'oblique': f'variant_{INDEX}_angle_60.jpg', 'top': f'variant_{INDEX}_angle_90.jpg'}

# ---- measured contract (metres) ------------------------------------------------
WIDTH, DEPTH = 14.20, 14.00      # street front by depth along the side street
WALL = .30
GROUND = .15                     # ground floor, one step above the walk
BAND1, BAND2 = 3.15, 6.25        # bottoms of the two string courses, each 0.25 deep; the floors are on top of them
FL1, FL2 = BAND1 + .25, BAND2 + .25
CEILING = 9.55                   # underside of the roof slab; the fascia band runs from here to EDGE
EDGE = 10.25                     # top of the facade wall and the outer edge of the tiled ledge
SETBACK = .70                    # the brick parapet stands this far in from the facade on the front and both sides
ROOF = 10.50                     # roof deck and the ledge's inner edge
PARAPET = 11.05
PLINTH = .35                     # concrete plinth at the foot of the front and side
PIER = .60                       # brick pier at the west end of the front
LEFT_BAY = (PIER, 3.60, 1.20)    # recessed balconies: x from, x to, depth
CORNER = (8.80, 1.50, 3.80)      # corner loggia: from x, depth on the front, length along the side
GLAZED_FROM = 10.80              # the corner room's glass wall starts here; tile panel west of it
SLAB_OUT = .20                   # the loggia slabs stand this far beyond the facade
MURAL = (4.90, 7.35, 4.35, 9.05)
CULTURAL = (5.15, 7.25)          # the cultural centre's doors
SIDE_COLUMNS = (5.95, 8.25, 10.55, 12.85)    # window columns along the side street
BACK_COLUMNS = (2.00, 5.20, 9.00, 12.20)    # window columns on the back, measured from the east corner
STAIR_HOUSE = (1.65, 7.20, 8.50, 12.90, 13.20)   # x from, x to, y from, y to, top
RAIL = 1.07
COURSE = .076
APRON = 1.50

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b3aea4', 'module': 'site paving'},
    'concrete': {'colour': '#d3ccbf', 'module': 'plinth, string courses, slabs and fascia'},
    'brick': {'colour': '#b8875c', 'module': 'buff brick'},
    'mortar': {'colour': '#d8c7ab', 'module': 'buff brick'},
    'tile': {'colour': '#c3cde0', 'module': 'azulejo tile'},
    'tile_blue': {'colour': '#2f4d8f', 'module': 'azulejo tile'},
    'frame': {'colour': '#6f5d49', 'module': 'window and door frames', 'roughness': .5},
    'rail': {'colour': '#5c5045', 'module': 'balcony rails', 'roughness': .45},
    'sign': {'colour': '#3a3631', 'module': 'sign bands', 'roughness': .5},
    'deck': {'colour': '#a9a49b', 'module': 'balcony decks'},
    'roofing': {'colour': '#9d9a94', 'module': 'roof membrane'},
    'equipment': {'colour': '#d9d8d3', 'module': 'rooftop units', 'roughness': .5},
    'door': {'colour': '#7c6a55', 'module': 'stair house door'},
    'floor': {'colour': '#8a7258', 'module': 'rooms'},
    'interior': {'colour': '#ddd6ca', 'module': 'rooms'},
    'glass': {'colour': '#3d464f', 'module': 'glazing', 'alpha': .45, 'roughness': .24, 'transmission': .28},
}


def r6(v):
    return round(v, 6)


class Face:
    """A vertical wall plane seen from outside. `origin` is its left end, `along` the unit
    direction to the right; the outward normal is along turned clockwise. A point is
    p(u, n, z): u along the face, n outward from it (negative is into the wall)."""

    def __init__(self, origin, along):
        self.o, self.a = origin, along
        self.out = (along[1], -along[0])

    def p(self, u, n, z):
        return (r6(self.o[0] + self.a[0] * u + self.out[0] * n), r6(self.o[1] + self.a[1] * u + self.out[1] * n), r6(z))

    def quad(self, clay, role, u0, u1, n, z0, z1, sign=1):
        clay.quad(role, self.p(u0, n, z0), self.p(u1, n, z0), self.p(u1, n, z1), self.p(u0, n, z1),
                  facing=(self.out[0] * sign, self.out[1] * sign, 0.0))

    def side(self, clay, role, u, n0, n1, z0, z1, sign):
        """A face square to the wall at u, facing along +a (sign 1) or -a."""
        clay.quad(role, self.p(u, n0, z0), self.p(u, n1, z0), self.p(u, n1, z1), self.p(u, n0, z1),
                  facing=(self.a[0] * sign, self.a[1] * sign, 0.0))

    def flat(self, clay, role, u0, u1, n0, n1, z, sign):
        clay.quad(role, self.p(u0, n0, z), self.p(u1, n0, z), self.p(u1, n1, z), self.p(u0, n1, z), facing=(0.0, 0.0, float(sign)))

    def box(self, clay, role, u0, u1, n0, n1, z0, z1):
        a, b = self.p(u0, n0, z0), self.p(u1, n1, z1)
        clay.box(role, a[0], b[0], a[1], b[1], z0, z1)


FRONT = Face((0.0, 0.0), (1.0, 0.0))            # u = x
EAST = Face((WIDTH, 0.0), (0.0, 1.0))           # u = y
BACK = Face((WIDTH, DEPTH), (-1.0, 0.0))        # u = WIDTH - x
WEST = Face((0.0, DEPTH), (0.0, -1.0))          # u = DEPTH - y; the party wall


# ---- openings -------------------------------------------------------------------
def opening(u0, u1, z0, z1, kind, **extra):
    return {'u': (u0, u1), 'z': (z0, z1), 'kind': kind, **extra}


L0, L1, LD = LEFT_BAY
CX, CD, CS = CORNER
SHOP_TOP = 2.75
WIN = (1.00, 2.60)               # upper windows: sill and head above their floor
PANEL = (.25, .95)               # tile panel under each side window, above its floor

OPENINGS = {
    'front': [opening(PIER + .15, L1 - .15, GROUND, SHOP_TOP, 'shopfront', mullions=(1.65, 2.55), transom=2.30),
              opening(*CULTURAL, GROUND, SHOP_TOP, 'entry', mullions=((CULTURAL[0] + CULTURAL[1]) / 2,), transom=2.35),
              opening(CX, WIDTH, GROUND, SHOP_TOP, 'shopfront', mullions=(10.15, 11.50, 12.85), transom=2.30, skip='b'),
              opening(L0, L1, BAND1, BAND2, 'void'), opening(L0, L1, BAND2, CEILING, 'void'),
              opening(CX, WIDTH, BAND1, CEILING, 'void', skip='b')],
    'east': [opening(0.0, CS, GROUND, SHOP_TOP, 'shopfront', mullions=(1.30, 2.60), transom=2.30, skip='a'),
             opening(0.0, CS, BAND1, CEILING, 'void', skip='a'),
             *[opening(c - .70, c + .70, GROUND, SHOP_TOP, 'door' if k == 1 else 'shopfront', mullions=() if k == 1 else (c,), transom=2.30)
               for k, c in enumerate(SIDE_COLUMNS)],
             *[opening(c - .50, c + .50, fl + WIN[0], fl + WIN[1], 'window', mullions=(c,)) for c in SIDE_COLUMNS for fl in (FL1, FL2)]],
    'back': [*[opening(c - .60, c + .60, fl + WIN[0], fl + WIN[1], 'window', mullions=(c,)) for c in BACK_COLUMNS for fl in (FL1, FL2)],
             opening(BACK_COLUMNS[0] - .60, BACK_COLUMNS[0] + .60, GROUND, 2.40, 'door'),
             *[opening(c - .60, c + .60, 1.00, 2.40, 'window', mullions=(c,)) for c in BACK_COLUMNS[1:]]],
    'west': [],
}


def inside(o, u, z):
    (a, b), (c, d) = o['u'], o['z']
    return a - 1e-9 <= u <= b + 1e-9 and c - 1e-9 <= z <= d + 1e-9


def skin(clay, face, u0, u1, z0, z1, openings, material, cuts=((), ()), inner=(None, None), thick=WALL, inner_u=None, heads=False):
    """One wall as a grid of faces. `material(u, z)` gives (role, proud) for the outer face
    of each cell, or (None, 0) where something else owns the surface. Every cell edge is
    shared with its neighbour, so no hairline shows. Openings get reveals of the wall's own
    thickness; a 'void' opening (a loggia) gets none, as the loggia builds its own sides.
    Where a proud band meets a flush cell, the step is closed."""
    iu0, iu1 = inner_u or (u0, u1)
    us = sorted({u0, u1, *(v for o in openings for v in o['u']), *(v for v in (*cuts[0], iu0, iu1) if u0 < v < u1)})
    zs = sorted({z0, z1, *(v for o in openings for v in o['z']), *(v for v in (*cuts[1], *(w for w in inner if w is not None)) if z0 < v < z1)})
    zi0, zi1 = inner[0] if inner[0] is not None else z0, inner[1] if inner[1] is not None else z1
    cells = {}
    for i, (ua, ub) in enumerate(pairwise(us)):
        for j, (za, zb) in enumerate(pairwise(zs)):
            um, zm = (ua + ub) / 2, (za + zb) / 2
            if any(inside(o, um, zm) for o in openings):
                continue
            role, proud = material(um, zm)
            cells[i, j] = (role, proud)
            if role is None:
                continue
            face.quad(clay, role, ua, ub, proud, za, zb)
            if role == 'brick':
                courses(clay, face, 'mortar', ua, ub, za, zb, proud + .003, COURSE, COURSE, .010)
                if heads:                                    # head joints on the street faces only, where they are seen close
                    head_joints(clay, face, ua, ub, za, zb, proud)
            if zi0 - 1e-9 <= za and zb <= zi1 + 1e-9 and iu0 - 1e-9 <= ua and ub <= iu1 + 1e-9:
                face.quad(clay, 'interior', ua, ub, -thick, za, zb, sign=-1)
    last_i = len(us) - 2
    for (i, j), (role, proud) in cells.items():
        if role is None or proud <= 1e-9:
            continue
        for k, sign, u in ((i - 1, -1, us[i]), (i + 1, 1, us[i + 1])):
            other = cells.get((k, j))
            if 0 <= k <= last_i and other is None:
                lower = 0.0                                   # an opening: its reveal closes the edge from the wall face
            else:
                lower = other[1] if other and other[0] is not None else 0.0
            if proud > lower + 1e-9:
                face.side(clay, role, u, lower, proud, zs[j], zs[j + 1], sign)
        for k, sign, z in ((j - 1, -1, zs[j]), (j + 1, 1, zs[j + 1])):
            other = cells.get((i, k))
            lower = other[1] if other and other[0] is not None else 0.0
            if proud > lower + 1e-9:
                face.flat(clay, role, us[i], us[i + 1], lower, proud, z, sign)
    for o in openings:
        if o['kind'] != 'void':
            reveal(clay, face, o, us, zs, material, thick)


def reveal(clay, face, o, us, zs, material, thick):
    (a, b), (c, d) = o['u'], o['z']
    role, _ = material((a + b) / 2, d + .01)
    role = role if role in ('brick', 'concrete') else 'brick'
    floor = 'concrete'
    for za, zb in pairwise(zs):
        if c - 1e-9 <= za and zb <= d + 1e-9:
            if o.get('skip') != 'a':
                face.side(clay, role, a, -thick, 0.0, za, zb, 1)
            if o.get('skip') != 'b':
                face.side(clay, role, b, -thick, 0.0, za, zb, -1)
    for ua, ub in pairwise(us):
        if a - 1e-9 <= ua and ub <= b + 1e-9:
            if o.get('skip') == 'a' and ua < a + thick - 1e-9:
                continue                                      # the corner: the other face's reveal already covers it
            face.flat(clay, role, ua, ub, -thick, 0.0, d, -1)
            face.flat(clay, floor, ua, ub, -thick, 0.0, c, 1)


def courses(clay, face, role, ua, ub, za, zb, n, start, pitch, height):
    """A strip `height` tall every `pitch` from `start`, clipped to this cell."""
    k = math.floor((za - start) / pitch)
    while True:
        z = round(start + k * pitch, 6)
        if z >= zb - 1e-6:
            break
        lo, hi = max(z, za), min(z + height, zb)
        if hi - lo > 1e-4 and z > start - 1e-9:
            face.quad(clay, role, ua, ub, n, lo, hi)
        k += 1


BRICK = .20                      # brick length with its head joint


def head_joints(clay, face, ua, ub, za, zb, proud):
    """A mortar head joint 10 mm wide every brick length, half a brick over on alternate
    courses, between the bed joints and clipped to this cell."""
    k = max(0, math.floor(za / COURSE))
    while k * COURSE < zb - 1e-6:
        lo, hi = max(k * COURSE + .010, za), min((k + 1) * COURSE, zb)
        if hi - lo > 1e-4:
            shift = BRICK / 2 if k % 2 else 0.0
            j = math.ceil((ua - shift) / BRICK)
            while shift + j * BRICK < ub - 1e-6:
                u = shift + j * BRICK
                a, b = max(u - .005, ua), min(u + .005, ub)
                if b - a > 1e-4:
                    face.quad(clay, 'mortar', a, b, proud + .003, lo, hi)
                j += 1
        k += 1


def frame(clay, face, o, inset=.08, width=.06, depth=.07, glass=True):
    """A bronze frame set back in the reveal, with mullions, a transom and glass. With
    skip 'a' or 'b' the frame stops short of that end: the corner post closes it."""
    (a, b), (c, d) = o['u'], o['z']
    a0 = a + (.0 if o.get('skip') == 'a' else .0005)
    b0 = b - (.0 if o.get('skip') == 'b' else .0005)
    c, d = c + .0005, d - .0005
    n1, n0 = -inset, -inset - depth
    if o.get('skip') != 'a':
        face.box(clay, 'frame', a0, a0 + width, n0, n1, c, d)
    if o.get('skip') != 'b':
        face.box(clay, 'frame', b0 - width, b0, n0, n1, c, d)
    face.box(clay, 'frame', a0, b0, n0, n1, c, c + width)
    face.box(clay, 'frame', a0, b0, n0, n1, d - width, d)
    for m in o.get('mullions', ()):
        face.box(clay, 'frame', m - .03, m + .03, n0 - .01, n1 + .01, c + width, d - width)
    if 'transom' in o:
        face.box(clay, 'frame', a0, b0, n0 - .005, n1 + .005, o['transom'] - .03, o['transom'] + .03)
    if glass:
        g0 = a0 + (0.0 if o.get('skip') == 'a' else width)
        g1 = b0 - (0.0 if o.get('skip') == 'b' else width)
        face.quad(clay, 'glass', g0, g1, (n0 + n1) / 2, c + width, d - width)
    if o['kind'] in ('entry', 'door', 'shopfront'):
        face.box(clay, 'concrete', a - (0.0 if o.get('skip') == 'a' else .03), b + (0.0 if o.get('skip') == 'b' else .03), n0 - .05, .02, c - .02, c + .002)


# ---- walls -----------------------------------------------------------------------
def facade_material(u, z):
    """Brick over a concrete plinth, with two concrete string courses and a fascia band
    standing 30 mm proud."""
    if z < PLINTH:
        return 'concrete', .03
    if BAND1 < z < FL1 or BAND2 < z < FL2 or CEILING < z < EDGE:
        return 'concrete', .03
    return 'brick', 0.0


def back_material(u, z):
    if z < PLINTH:
        return 'concrete', 0.0
    return 'brick', 0.0


def walls(clay):
    cuts_z = (PLINTH, BAND1, FL1, BAND2, FL2, CEILING)
    front = OPENINGS['front']
    skin(clay, FRONT, 0.0, WIDTH, 0.0, EDGE, front, facade_material, cuts=((), cuts_z), inner=(GROUND, CEILING), inner_u=(WALL, WIDTH - WALL), heads=True)
    east = OPENINGS['east']
    skin(clay, EAST, 0.0, DEPTH, 0.0, EDGE, east, facade_material, cuts=((WALL,), cuts_z), inner=(GROUND, CEILING), inner_u=(CS, DEPTH - WALL), heads=True)
    back = OPENINGS['back']
    skin(clay, BACK, 0.0, WIDTH, 0.0, EDGE, back, back_material, cuts=((), (PLINTH, CEILING)), inner=(GROUND, CEILING), inner_u=(WALL, WIDTH - WALL))
    skin(clay, WEST, 0.0, DEPTH, 0.0, EDGE, [], back_material, cuts=((), (PLINTH,)), inner_u=(WALL, DEPTH - WALL))
    for face, items in ((FRONT, front), (EAST, east), (BACK, back)):
        for o in items:
            if o['kind'] == 'void':
                continue
            frame(clay, face, o)
            if o['kind'] == 'window':
                face.box(clay, 'concrete', o['u'][0] - .05, o['u'][1] + .05, -.08, .05, o['z'][0] - .06, o['z'][0] + .005)   # sill
    # the corner post where the cafe glass turns the corner, and the cafe's soffit under the slab
    clay.box('frame', WIDTH - .12, WIDTH, 0.0, .12, GROUND, SHOP_TOP)
    side_panels(clay)
    signs(clay)
    mural(clay)


def side_panels(clay):
    """A blue-and-white tile panel under each upper window on the side street."""
    for c in SIDE_COLUMNS:
        for fl in (FL1, FL2):
            EAST.box(clay, 'tile', c - .50, c + .50, 0.0, .02, fl + PANEL[0], fl + PANEL[1])
            for z in (fl + PANEL[0] + .04, fl + PANEL[1] - .07):
                EAST.box(clay, 'tile_blue', c - .46, c + .46, .02, .025, z, z + .03)


def signs(clay):
    """Dark sign bands over the cultural centre and over the cafe on both its faces."""
    FRONT.box(clay, 'sign', CULTURAL[0] + .10, CULTURAL[1] - .10, 0.0, .05, SHOP_TOP + .05, BAND1 - .05)
    FRONT.box(clay, 'sign', CX + .60, CX + 2.40, 0.0, .05, SHOP_TOP + .05, BAND1 - .05)


def mural(clay):
    """The azulejo panel: a dark blue frame, a pale field and a robed figure with a halo."""
    x0, x1, z0, z1 = MURAL
    FRONT.box(clay, 'tile_blue', x0, x1, 0.0, .05, z0, z1)
    f = .14
    FRONT.quad(clay, 'tile', x0 + f, x1 - f, .051, z0 + f, z1 - f)
    cx = (x0 + x1) / 2
    n = .056
    # figure: robe, sleeves, head and halo, standing on a ground line
    robe = [(cx - .42, z0 + .45), (cx + .42, z0 + .45), (cx + .30, z0 + 2.90), (cx - .30, z0 + 2.90)]
    FRONT.box(clay, 'tile_blue', x0 + f + .10, x1 - f - .10, n - .002, n, z0 + .38, z0 + .45)
    clay.polygon('tile_blue', [FRONT.p(u, n, z) for u, z in robe], facing=(0, -1, 0))
    for s in (-1, 1):
        arm = [(cx + s * .30, z0 + 2.80), (cx + s * .62, z0 + 2.30), (cx + s * .52, z0 + 2.15), (cx + s * .22, z0 + 2.55)]
        clay.polygon('tile_blue', [FRONT.p(u, n, z) for u, z in (arm if s < 0 else arm[::-1])], facing=(0, -1, 0))
    head = [(cx + .22 * math.cos(t), z0 + 3.25 + .26 * math.sin(t)) for t in (2 * math.pi * k / 12 for k in range(12))]
    clay.polygon('tile_blue', [FRONT.p(u, n, z) for u, z in head], facing=(0, -1, 0))
    halo = [(cx + .42 * math.cos(t), z0 + 3.30 + .42 * math.sin(t)) for t in (math.pi * k / 10 for k in range(11))]
    for (ua, za), (ub, zb) in pairwise(halo):
        clay.polygon('tile_blue', [FRONT.p(ua, n, za), FRONT.p(ub, n, zb), FRONT.p(ub, n, zb - .06), FRONT.p(ua, n, za - .06)], facing=(0, -1, 0))
    for k in range(5):                                                  # flowers by the figure
        u, z = cx + .75 * (1 if k % 2 else -1), z0 + .9 + k * .45
        clay.polygon('tile_blue', [FRONT.p(u + .07 * math.cos(t), n, z + .07 * math.sin(t)) for t in (2 * math.pi * m / 6 for m in range(6))], facing=(0, -1, 0))


# ---- loggias ---------------------------------------------------------------------
def picket_rail(clay, a, b, z, height=RAIL, posts=1.8):
    """A bronze picket rail from plan point a to b on a deck at height z."""
    length = math.dist(a, b)
    ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    count = max(1, math.ceil(length / posts))
    for k in range(count + 1):
        x, y = a[0] + ux * length * k / count, a[1] + uy * length * k / count
        clay.box('rail', x - .025, x + .025, y - .025, y + .025, z, z + height)
    along_box(clay, 'rail', (a[0], a[1], z + height), (b[0], b[1], z + height), .06, .05, 0.0)
    along_box(clay, 'rail', (a[0], a[1], z + .10), (b[0], b[1], z + .10), .03, 0.0, .03)
    n = int(length / .11)
    for k in range(1, n):
        x, y = a[0] + ux * length * k / n, a[1] + uy * length * k / n
        clay.box('rail', x - .008, x + .008, y - .008, y + .008, z + .13, z + height - .05)


def glazed_wall(clay, face, u0, u1, z0, z1, door=None):
    """A storey-high bronze glazed wall, with an optional door leaf."""
    o = opening(u0, u1, z0, z1, 'glazing', mullions=tuple(u0 + (u1 - u0) * k / max(1, round((u1 - u0) / 1.2)) for k in range(1, max(1, round((u1 - u0) / 1.2)))),
                transom=z0 + 2.20)
    frame(clay, face, o, inset=0.0)


def left_loggias(clay):
    """Two recessed balconies in the west bay: brick sides, a concrete deck and soffit,
    a tile band over glazed doors at the back, and a picket rail at the facade line."""
    back = Face((L0, LD), (1.0, 0.0))
    for z0, z1 in ((FL1, BAND2), (FL2, CEILING)):
        clay.quad('deck', (L0, 0.0, z0), (L1, 0.0, z0), (L1, LD, z0), (L0, LD, z0), facing=(0, 0, 1))
        clay.quad('concrete', (L0, 0.0, z0 - .25), (L1, 0.0, z0 - .25), (L1, 0.0, z0), (L0, 0.0, z0), facing=(0, -1, 0))      # slab edge
        clay.quad('concrete', (L0, 0.0, z1), (L0, LD, z1), (L1, LD, z1), (L1, 0.0, z1), facing=(0, 0, -1))
        for x, s in ((L0, 1), (L1, -1)):
            clay.quad('brick', (x, 0.0, z0), (x, LD, z0), (x, LD, z1), (x, 0.0, z1), facing=(s, 0, 0))
        band = z1 - .45
        back.quad(clay, 'tile', 0.0, L1 - L0, 0.0, band, z1)
        back.box(clay, 'tile_blue', 0.0, L1 - L0, 0.0, .01, band + .02, band + .05)
        glazed_wall(clay, back, 0.0, L1 - L0, z0, band)
        picket_rail(clay, (L0 + .03, .04), (L1 - .03, .04), z0)
    # under the lower balcony: the slab edge is the string course; the shopfront sits below in the wall


def corner_loggia(clay):
    """The corner loggia on both upper floors: an L-shaped balcony round a glazed corner
    room, the slabs standing SLAB_OUT beyond the facade with rails on both faces."""
    gx = WIDTH - CD                     # the corner room's east glass
    front_back = Face((CX, CD), (1.0, 0.0))
    for z0, z1 in ((FL1, BAND2), (FL2, CEILING)):
        slab_bottom = z0 - .25
        # deck, slab edge and soffit: one L-shaped slab
        deck = [(CX, -SLAB_OUT), (WIDTH + SLAB_OUT, -SLAB_OUT), (WIDTH + SLAB_OUT, CS), (gx, CS), (gx, CD), (CX, CD)]
        clay.polygon('deck', [(x, y, z0) for x, y in deck], facing=(0, 0, 1))
        if z0 == FL2:
            clay.polygon('concrete', [(x, y, slab_bottom) for x, y in deck[::-1]], facing=(0, 0, -1))      # the lower loggia's ceiling
        else:                                                    # over the cafe only the projection; inside, the cafe's ceiling
            clay.quad('concrete', (CX, -SLAB_OUT, slab_bottom), (CX, 0.0, slab_bottom), (WIDTH + SLAB_OUT, 0.0, slab_bottom), (WIDTH + SLAB_OUT, -SLAB_OUT, slab_bottom), facing=(0, 0, -1))
            clay.quad('concrete', (WIDTH, 0.0, slab_bottom), (WIDTH, CS, slab_bottom), (WIDTH + SLAB_OUT, CS, slab_bottom), (WIDTH + SLAB_OUT, 0.0, slab_bottom), facing=(0, 0, -1))
        clay.quad('concrete', (CX, -SLAB_OUT, slab_bottom), (WIDTH + SLAB_OUT, -SLAB_OUT, slab_bottom), (WIDTH + SLAB_OUT, -SLAB_OUT, z0), (CX, -SLAB_OUT, z0), facing=(0, -1, 0))
        clay.quad('concrete', (WIDTH + SLAB_OUT, -SLAB_OUT, slab_bottom), (WIDTH + SLAB_OUT, CS, slab_bottom), (WIDTH + SLAB_OUT, CS, z0), (WIDTH + SLAB_OUT, -SLAB_OUT, z0), facing=(1, 0, 0))
        clay.quad('concrete', (CX, -SLAB_OUT, slab_bottom), (CX, -SLAB_OUT, z0), (CX, 0.0, z0), (CX, 0.0, slab_bottom), facing=(-1, 0, 0))
        clay.quad('concrete', (WIDTH, CS, slab_bottom), (WIDTH + SLAB_OUT, CS, slab_bottom), (WIDTH + SLAB_OUT, CS, z0), (WIDTH, CS, z0), facing=(0, 1, 0))
        if z1 == CEILING:                                         # the roof slab's soffit; the lower ceiling is the upper slab's bottom
            ceil = [(CX, 0.0), (WIDTH, 0.0), (WIDTH, CS), (gx, CS), (gx, CD), (CX, CD)]
            clay.polygon('concrete', [(x, y, z1) for x, y in ceil[::-1]], facing=(0, 0, -1))
        # west end of the loggia, brick, and the brick return at its back end on the side
        clay.quad('brick', (CX, 0.0, z0), (CX, CD, z0), (CX, CD, z1), (CX, 0.0, z1), facing=(1, 0, 0))
        clay.quad('brick', (gx, CS, z0), (WIDTH, CS, z0), (WIDTH, CS, z1), (gx, CS, z1), facing=(0, -1, 0))
        # the back of the front strip: a tile panel, then the corner room's glass; its east glass
        front_back.quad(clay, 'tile', 0.0, GLAZED_FROM - CX, 0.0, z0, z1)
        for k in range(1, 6):
            front_back.box(clay, 'tile_blue', .08, GLAZED_FROM - CX - .08, 0.0, .01, z0 + k * (z1 - z0) / 6 - .015, z0 + k * (z1 - z0) / 6 + .015)
        glazed_wall(clay, front_back, GLAZED_FROM - CX, gx - CX, z0, z1)
        glazed_wall(clay, Face((gx, CD), (0.0, 1.0)), 0.0, CS - CD, z0, z1)
        clay.box('frame', gx - .06, gx + .06, CD - .06, CD + .06, z0, z1)            # corner post of the glazed room
        # rails on the slab edges, along the front and down the side
        e = .05
        picket_rail(clay, (CX + .03, -SLAB_OUT + e), (WIDTH + SLAB_OUT - e, -SLAB_OUT + e), z0)
        picket_rail(clay, (WIDTH + SLAB_OUT - e, -SLAB_OUT + e), (WIDTH + SLAB_OUT - e, CS - .03), z0)
    # under the lower slab: the cafe's own soffit is the slab bottom; close the slab's
    # projection over the cafe glass with the same concrete


# ---- roof ------------------------------------------------------------------------
def along_box(clay, role, a, b, width, below, above):
    axis = unit(sub(b, a))
    across = unit(cross(axis, (0.0, 0.0, 1.0)))
    up = cross(across, axis)
    corners = []
    for p in (a, b):
        for s in (-1, 1):
            for t in (-below, above):
                corners.append(tuple(r6(p[i] + across[i] * s * width / 2 + up[i] * t) for i in range(3)))
    (a0, a1, a2, a3, b0, b1, b2, b3) = corners
    middle = tuple((a[i] + b[i]) / 2 + up[i] * (above - below) / 2 for i in range(3))      # the box's own centre
    for quad in ((a0, a1, a3, a2), (b0, b2, b3, b1), (a0, b0, b1, a1), (a2, a3, b3, b2), (a1, b1, b3, a3), (a0, a2, b2, b0)):
        facing = sub(tuple(sum(p[i] for p in quad) / 4 for i in range(3)), middle)
        clay.quad(role, *quad, facing=facing)


def roof(clay):
    """The roof: a tiled ledge sloping up from the facade top to a set-back brick parapet on
    the front and both sides, the parapet on the wall line at the back, a membrane deck, the
    stair house and four condensing units."""
    s = SETBACK
    t = .25                                   # parapet thickness
    inner = [(s, s), (WIDTH - s, s), (WIDTH - s, DEPTH - t), (s, DEPTH - t)]
    # tiled ledge: front, east and west, each a sloped quad, mitred at the front corners
    outer = [(0.0, 0.0), (WIDTH, 0.0), (WIDTH, DEPTH), (0.0, DEPTH)]
    ledges = [((outer[0], outer[1]), (inner[1], inner[0]), (0, -1)),
              ((outer[1], (WIDTH, DEPTH - t)), (inner[2], inner[1]), (1, 0)),
              (((0.0, DEPTH - t), outer[0]), (inner[0], inner[3]), (-1, 0))]
    for (a, b), (c, d), (fx, fy) in ledges:
        ring = [(*a, EDGE), (*b, EDGE), (*c, ROOF), (*d, ROOF)]
        clay.polygon('tile', ring, facing=(fx * .3, fy * .3, 1))
    for (a, b), (c, d), (fx, fy) in ledges:                          # two dark blue lines along each ledge
        for f in (.12, .55):                                   # fraction of the way up the ledge
            p = [(a[i] + (d[i] - a[i]) * f) for i in range(2)], [(b[i] + (c[i] - b[i]) * f) for i in range(2)]
            z = EDGE + (ROOF - EDGE) * f + .004
            q = [(a[i] + (d[i] - a[i]) * (f + .05)) for i in range(2)], [(b[i] + (c[i] - b[i]) * (f + .05)) for i in range(2)]
            z2 = EDGE + (ROOF - EDGE) * (f + .05) + .004
            clay.polygon('tile_blue', [(*p[0], z), (*p[1], z), (*q[1], z2), (*q[0], z2)], facing=(fx * .3, fy * .3, 1))
    # parapet: set back on the front and both sides, on the wall line at the back
    clay.box('brick', s, WIDTH - s, s, s + t, ROOF, PARAPET)                        # front
    clay.box('brick', WIDTH - s - t, WIDTH - s, s + t, DEPTH - t, ROOF, PARAPET)    # east
    clay.box('brick', s, s + t, s + t, DEPTH - t, ROOF, PARAPET)                    # west
    clay.box('brick', 0.0, WIDTH, DEPTH - t, DEPTH, EDGE, PARAPET)                  # back, on the back wall, over the ledges' ends
    c = .03                                                                         # copings, 30 mm over each side
    clay.box('concrete', s - c, WIDTH - s + c, s - c, s + t + c, PARAPET, PARAPET + .06)
    clay.box('concrete', WIDTH - s - t - c, WIDTH - s + c, s + t + c, DEPTH - t - c, PARAPET, PARAPET + .06)
    clay.box('concrete', s - c, s + t + c, s + t + c, DEPTH - t - c, PARAPET, PARAPET + .06)
    clay.box('concrete', -c, WIDTH + c, DEPTH - t - c, DEPTH + c, PARAPET, PARAPET + .06)
    clay.quad('roofing', (s + t, s + t, ROOF), (WIDTH - s - t, s + t, ROOF), (WIDTH - s - t, DEPTH - t, ROOF), (s + t, DEPTH - t, ROOF), facing=(0, 0, 1))
    stair_house(clay)
    for x, y in ((2.55, 8.05), (3.95, 8.05), (8.10, 9.80), (8.10, 10.95)):
        clay.box('equipment', x - .40, x + .40, y - .30, y + .30, ROOF, ROOF + .80)
        clay.box('frame', x - .30, x + .30, y - .31, y - .30, ROOF + .15, ROOF + .65)


def stair_house(clay):
    x0, x1, y0, y1, top = STAIR_HOUSE
    door = (5.70, 6.70)
    house = Face((x0, y0), (1.0, 0.0))
    skin(clay, house, 0.0, x1 - x0, ROOF, top - .25, [opening(door[0] - x0, door[1] - x0, ROOF, ROOF + 2.10, 'door')], back_material,
         thick=.25, inner_u=(0.0, 0.0))
    house.box(clay, 'door', door[0] - x0 + .04, door[1] - x0 - .04, -.21, -.17, ROOF + .02, ROOF + 2.08)
    for face, length in ((Face((x1, y0), (0.0, 1.0)), y1 - y0), (Face((x1, y1), (-1.0, 0.0)), x1 - x0), (Face((x0, y1), (0.0, -1.0)), y1 - y0)):
        face.quad(clay, 'brick', 0.0, length, 0.0, ROOF, top - .25)
        courses(clay, face, 'mortar', 0.0, length, ROOF, top - .25, .003, COURSE, COURSE, .010)
    clay.box('concrete', x0 - .05, x1 + .05, y0 - .05, y1 + .05, top - .25, top)


# ---- site and rooms --------------------------------------------------------------
def site(clay):
    """Paving along the front and the side street."""
    clay.box('paving', -0.0, WIDTH + APRON, -APRON, 0.0, 0.0, .02)
    clay.box('paving', WIDTH, WIDTH + APRON, 0.0, DEPTH, 0.0, .02)


def rooms(clay):
    """Floors and ceilings on every storey and partitions, so every opening has a room
    behind it. Nothing comes nearer an outside face than the inner face of the wall."""
    i0, i1, j0, j1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
    for z in (GROUND + .01,):
        clay.quad('floor', (i0, j0, z), (i1, j0, z), (i1, j1, z), (i0, j1, z), facing=(0, 0, 1))
    gx = WIDTH - CD
    for fl, ceiling in ((FL1, BAND2), (FL2, CEILING)):
        # upper floors stop at the loggias
        ring = [(i0, j0), (L0, j0), (L0, LD), (L1, LD), (L1, j0), (CX, j0), (CX, CD), (gx, CD), (gx, CS), (i1, CS), (i1, j1), (i0, j1)]
        clay.polygon('floor', [(x, y, fl) for x, y in ring], facing=(0, 0, 1))
        clay.polygon('interior', [(x, y, ceiling) for x, y in ring[::-1]], facing=(0, 0, -1))
        clay.box('interior', i0, 6.50, 6.20, 6.30, fl, ceiling)
        clay.box('interior', 8.40, i1, 6.20, 6.30, fl, ceiling)
        clay.box('interior', 7.20, 7.30, 6.30, j1, fl, ceiling)
    clay.quad('interior', (i0, j0, BAND1), (i0, j1, BAND1), (i1, j1, BAND1), (i1, j0, BAND1), facing=(0, 0, -1))
    clay.box('interior', CX - .10, CX, j0, 5.0, GROUND, BAND1)                  # cafe and cultural centre apart
    clay.box('interior', i0, i1, 8.60, 8.70, GROUND, BAND1)                     # back of house


def build():
    clay = Clay()
    walls(clay)
    left_loggias(clay)
    corner_loggia(clay)
    roof(clay)
    site(clay)
    rooms(clay)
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


CAMERAS = ('front', 'front_corner', 'aerial', 'top', 'left_side', 'right_side', 'rear', 'rear_side', 'facade_close', 'mural_close',
           'loggia_close', 'corner_close', 'entrance_contact', 'cafe_contact', 'roof_contact', 'match_front', 'match_oblique', 'match_top')


def entrances():
    """Every door, measured from the model's own numbers (authoring frame)."""
    side_door = OPENINGS['east'][3]
    back = next(o for o in OPENINGS['back'] if o['kind'] == 'door')
    return [
        {'kind': 'cultural centre doors', 'facade': 'street', 'centre_xy_m': [round(sum(CULTURAL) / 2, 3), 0.0], 'route_direction': [0, -1],
         'clear_width_m': round(CULTURAL[1] - CULTURAL[0] - .30, 2), 'door_height_m': round(2.35 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'a pair of glazed doors under a transom; one 0.15 m step up from the paving'},
        {'kind': 'cafe doors', 'facade': 'street corner', 'centre_xy_m': [round(CX + .70, 3), 0.0], 'route_direction': [0, -1],
         'clear_width_m': .90, 'door_height_m': round(2.30 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'the westmost bay of the corner shopfront'},
        {'kind': 'residential door', 'facade': 'east (side street)', 'centre_xy_m': [WIDTH, round(sum(side_door['u']) / 2, 3)], 'route_direction': [1, 0],
         'clear_width_m': round(side_door['u'][1] - side_door['u'][0] - .30, 2), 'door_height_m': round(2.30 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'the door to the stair for the flats above'},
        {'kind': 'back door', 'facade': 'back', 'centre_xy_m': [round(WIDTH - sum(back['u']) / 2, 3), DEPTH], 'route_direction': [0, 1],
         'clear_width_m': round(back['u'][1] - back['u'][0] - .30, 2), 'door_height_m': round(2.40 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'inferred service door'},
    ]


def prework(candidate):
    return {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'variant_index': INDEX, 'state': 'prework', 'keeper_claimed': False,
        'runtime_seed_allowed': False, 'sources': source_lock(),
        'gate_a': {'front_oblique_top_coherent': True,
                   'note': 'The street view, oblique and roof view show one building: the same corner block, mural, loggias, cafe, tiled roof ledge and stair house.'},
        'measurement_contract': {
            'dimensions_m': {'width': WIDTH, 'depth': DEPTH, 'ground_floor': GROUND, 'string_courses': [BAND1, BAND2], 'floors': [GROUND, FL1, FL2],
                             'roof_slab_underside': CEILING, 'facade_top': EDGE, 'roof': ROOF, 'parapet': PARAPET, 'parapet_setback': SETBACK,
                             'stair_house_top': STAIR_HOUSE[4]},
            'storeys': 3, 'storey_policy': 'fixed_authored_assembly', 'dwellings': 'flats on the two upper floors (count not shown)',
            'scale_basis': ('No image carries a scale. One pinhole camera per image was fitted by least squares to 11 points in the street view and 15 in '
                            'the oblique, sharing one set of block dimensions and three side-street tile panels seen in both, with the upper floor-to-floor '
                            'height taken as 3.1 m (RMS 17.0 px and 9.9 px). The fit holds the depth only loosely; the depth is set at 14 m from the roof view, '
                            'whose tilt is measured from the front face it shows.'),
            'source_measurements': {
                'front': ['Street view from across the street, south-east of the corner, a little above eye level.',
                          'West bay: a brick pier, then recessed balconies on both upper floors with picket rails at the facade line, a tile band over glazed doors, and a glazed shop front below.',
                          'Middle: a tall azulejo panel of a robed figure with a halo, in a dark blue frame, across both upper floors; the cultural centre doors below under a sign band.',
                          'Corner: on both upper floors a loggia wraps the corner round a glazed room, with a tile panel at its west end; slabs stand a little proud with picket rails; the roof slab caps it. The cafe shop front wraps the corner below.',
                          'Two concrete string courses at the upper floors, a concrete plinth, and a concrete fascia band at the top.',
                          'Side street: tall windows in regular columns on both upper floors with a tile panel under each; shop fronts and a door below.'],
                'oblique': ['High view from the south-east over the corner.',
                            'The roof edge is a tiled ledge sloping up from the facade top to a brick parapet set back about 0.7 m, on the front and the side street.',
                            'A brick stair house with a door stands on the roof toward the back and west, with condensing units beside it.'],
                'top': ['Steep view from above, street at the bottom. The tile band runs round the front and both sides; the parapet at the back stands on the wall line.',
                        'The stair house is a box toward the back left; two condensing units in front of it and two east of it.']},
            'source_conflicts': [
                'Catalogue text. It describes a narrow triplex about 8 by 12 m with exterior wrought-iron spiral stairs, an awning and bistro tables. All three images show a three-storey corner block about 14 m wide with recessed balconies, a tile mural and a corner loggia, and no exterior stair. The images govern.',
                'Scale. With 3.1 m storeys the people in the street view stand about 2.2 m tall; the storey heights govern.',
                'Width. The catalogue allows at most 10 m of frontage; the fit gives 14.2 m. The images govern.',
                'Depth. The two fitted cameras hold the depth only loosely (12.8 to 20 m fit almost equally well). The roof view, corrected for its tilt, gives about 14 m; built 14 m.'],
            'hidden_assumptions': [
                'The west face is a blank brick party wall: in every image a lower building stands against it.',
                'The back face is inferred: four window columns on the upper floors, a service door and windows below.',
                'Interiors are schematic: the cafe and the cultural centre on the ground floor, flats above.',
                'People, planting beds, the bench, the street and the neighbours belong to the site; only the paving along the front and side is modelled.']},
        'roof_contract': {'form': 'flat roof behind a set-back brick parapet, a tiled ledge on the front and both sides, a stair house and condensing units',
                          'weathering': 'one closed roof; the ledge drains outward over the fascia band'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed joints are thin geometry strips; the azulejo pattern is reduced to pale tile with dark blue lines, and the mural to a framed figure silhouette'},
        'identity_contract': ['three-storey buff-brick corner block with concrete string courses', 'tall blue-and-white tile mural of a robed figure across the upper floors',
                              'recessed balconies in the west bay', 'corner loggia on both upper floors round a glazed corner room, with picket rails',
                              'glazed cafe wrapping the corner and the cultural centre doors on the street', 'tiled ledge at the roof edge in front of a set-back parapet',
                              'tile panels under the side-street windows', 'brick stair house on the roof'],
        'programme_contract': {'storeys': 3, 'ground_floor': ['cafe', 'cultural centre'], 'upper_floors': 'flats'},
        'contact_contract': {'base_datum_m': 0.0, 'lowest_geometry_m': 0.0, 'threshold_rise_m': GROUND,
                             'ground': 'paving 20 mm high, 1.5 m deep, along the front and the side street; nothing below grade'},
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
        'storeys': 3,
        'entrances': {'doors': entrances()},
    }
    (out / 'build-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    (out / 'prework-manifest.json').write_text(json.dumps(prework(candidate), indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'candidate': candidate, 'native_dimensions_m': report['native_dimensions_m'], 'triangles': report['model']['triangles'],
                      'bytes': len(data), 'sha256': report['model']['sha256']}))


if __name__ == '__main__':
    main()
