"""Build the Mile End Cultural Triplex, Cafe Ground Floor, as an RLASM 6.1 architectural-clay GLB.

Exact variant: `mile_end_cultural_triplex` / `mile_end_cafe_ground` (variant 0). The three
locked images show a three-storey buff-brick corner building: a cultural centre and a
glazed corner cafe at street level, recessed balconies in the west bay, a tall blue-and-
white tile mural of a robed friar in the middle of the front, a corner loggia on both upper
floors wrapping round a glazed corner room, three window bays and a recessed bay along the
side street, concrete string courses, a thin roof slab, a tiled ledge in front of a set-back
brick parapet, and a brick stair house on the roof. The model is plain constructive geometry
written with the shared `clay_kit`.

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
CEILING = 9.65                   # underside of the roof slab
EDGE = 9.95                      # top of the roof slab's edge and the outer edge of the tiled ledge
FASCIA_OUT = .10                 # the roof slab's edge stands this far beyond the brick; over the corner loggia, SLAB_OUT
SETBACK = .70                    # the brick parapet stands this far in from the facade on the front and both sides
ROOF = 10.20                     # roof deck and the ledge's inner edge
PARAPET = 10.72
PLINTH = .35                     # concrete plinth at the foot of the front and side
PIER = .60                       # brick pier at the west end of the front
LEFT_BAY = (PIER, 3.60, 1.20)    # the west bay, recessed on every floor: x from, x to, depth
CORNER = (8.80, 1.50, 3.80)      # corner loggia: from x, depth on the front, length along the side
GLAZED_FROM = 10.30              # the tile panel at the loggia's west end stops here and the corner room's glass begins
ROOM_IN = .70                    # the corner room's side glass stands this far in from the side street face
SLAB_OUT = .20                   # the loggia slabs, and the roof slab over the loggia, stand this far beyond the facade
MURAL = (4.90, 7.35, 4.35, 9.05)
CULTURAL = (5.15, 7.25)          # the cultural centre's doors
SIDE_COLUMNS = (5.95, 8.25, 10.55)           # window columns along the side street
SIDE_BAY = (11.90, 13.50, 1.20)  # the recessed entry and balconies at the side street's north end: y from, y to, depth
BACK_COLUMNS = (2.30, 5.20, 9.00, 12.20)     # window columns on the back, measured from the east corner
STAIR_HOUSE = (1.65, 7.20, 8.50, 12.90, round(ROOF + 2.70, 2))   # x from, x to, y from, y to, top
RAIL = 1.07
COURSE = .076
JOINT = .005                     # mortar strips stand this far proud of the brick
APRON = 1.50

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b3aea4', 'module': 'site paving'},
    'concrete': {'colour': '#d3ccbf', 'module': 'plinth, string courses, slabs and fascia'},
    'brick': {'colour': '#a88b6d', 'module': 'buff brick'},
    'mortar': {'colour': '#cdc2b0', 'module': 'buff brick'},
    'tile': {'colour': '#c3cde0', 'module': 'azulejo tile'},
    'tile_blue': {'colour': '#2f4d8f', 'module': 'azulejo tile'},
    'ledge': {'colour': '#6d7ea6', 'module': 'azulejo tile on the roof ledge'},
    'frame': {'colour': '#6f5d49', 'module': 'window and door frames', 'roughness': .5},
    'rail': {'colour': '#5c5045', 'module': 'balcony rails and guards', 'roughness': .45},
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
Y0, Y1, RD = SIDE_BAY
GX = WIDTH - ROOM_IN             # the corner room's side glass
XR = WIDTH - RD - WALL           # the room face of the side bay's back wall
SHOP_TOP = 2.75
WIN = (1.00, 2.60)               # upper windows: sill and head above their floor
PANEL = (.25, .95)               # tile panel under each side window, above its floor
LEVELS = ((GROUND, BAND1), (FL1, BAND2), (FL2, CEILING))    # each storey: floor and ceiling

OPENINGS = {
    'front': [opening(*CULTURAL, GROUND, SHOP_TOP, 'entry', mullions=((CULTURAL[0] + CULTURAL[1]) / 2,), transom=2.35),
              opening(CX, WIDTH, GROUND, SHOP_TOP, 'shopfront', mullions=(10.15, 11.50, 12.85), transom=2.30, skip='b'),
              opening(L0, L1, 0.0, BAND1, 'void'), opening(L0, L1, BAND1, BAND2, 'void'), opening(L0, L1, BAND2, CEILING, 'void'),
              opening(CX, WIDTH, BAND1, CEILING, 'void', skip='b')],
    'east': [opening(0.0, CS, GROUND, SHOP_TOP, 'shopfront', mullions=(1.30, 2.60), transom=2.30, skip='a'),
             opening(0.0, CS, BAND1, CEILING, 'void', skip='a'),
             *[opening(c - .70, c + .70, GROUND, SHOP_TOP, 'shopfront', mullions=(c,), transom=2.30) for c in SIDE_COLUMNS],
             *[opening(c - .50, c + .50, fl + WIN[0], fl + WIN[1], 'window', mullions=(c,)) for c in SIDE_COLUMNS for fl in (FL1, FL2)],
             opening(Y0, Y1, 0.0, BAND1, 'void'), opening(Y0, Y1, FL1, BAND2, 'void'), opening(Y0, Y1, FL2, CEILING, 'void')],
    'back': [*[opening(c - .60, c + .60, fl + WIN[0], fl + WIN[1], 'window', mullions=(c,)) for c in BACK_COLUMNS for fl in (FL1, FL2)],
             opening(BACK_COLUMNS[0] - .60, BACK_COLUMNS[0] + .60, GROUND, 2.40, 'door'),
             *[opening(c - .60, c + .60, 1.00, 2.40, 'window', mullions=(c,)) for c in BACK_COLUMNS[1:]]],
    'west': [],
}
BAY_DOORS = (opening(.20, Y1 - Y0 - .20, GROUND, 2.50, 'door', transom=2.20),        # in the side bay's back wall: the residential door
             opening(.30, 1.30, FL1, FL1 + 2.30, 'door'), opening(.30, 1.30, FL2, FL2 + 2.30, 'door'))
PARTITIONS = ((WALL, 6.50, 7.00, 7.10, 'upper'), (8.40, WIDTH - WALL, 7.00, 7.10, 'upper'), (7.20, 7.30, 7.10, DEPTH - WALL, 'upper'),
              (CX - .10, CX, WALL, 5.00, 'ground'), (WALL, WIDTH - WALL, 9.40, 9.50, 'ground'))


def in_level(z):
    return any(a < z < b for a, b in LEVELS)


def inside(o, u, z):
    (a, b), (c, d) = o['u'], o['z']
    return a - 1e-9 <= u <= b + 1e-9 and c - 1e-9 <= z <= d + 1e-9


def skin(clay, face, u0, u1, z0, z1, openings, material, cuts=((), ()), liner=None, thick=WALL, heads=False):
    """One wall as a grid of faces. `material(u, z)` gives (role, proud) for the outer face
    of each cell, or (None, 0) where something else owns the surface. `liner(u, z)` says
    whether a room stands behind the cell, which then gets an interior face at the wall's
    inner plane. Every cell edge is shared with its neighbour, so no hairline shows.
    Openings get reveals of the wall's own thickness; a 'void' opening (a loggia) gets none,
    as the loggia builds its own sides. Where a proud band meets a flush cell, the step is
    closed."""
    us = sorted({u0, u1, *(v for o in openings for v in o['u']), *(v for v in cuts[0] if u0 < v < u1)})
    zs = sorted({z0, z1, *(v for o in openings for v in o['z']), *(v for v in cuts[1] if z0 < v < z1)})
    cells = {}
    for i, (ua, ub) in enumerate(pairwise(us)):
        for j, (za, zb) in enumerate(pairwise(zs)):
            um, zm = (ua + ub) / 2, (za + zb) / 2
            if any(inside(o, um, zm) for o in openings):
                continue
            role, proud = material(um, zm)
            cells[i, j] = (role, proud)
            if role is not None:
                face.quad(clay, role, ua, ub, proud, za, zb)
                if role == 'brick':
                    courses(clay, face, 'mortar', ua, ub, za, zb, proud + JOINT, COURSE, COURSE, .010)
                    if heads:                                    # head joints on the street faces only, where they are seen close
                        head_joints(clay, face, ua, ub, za, zb, proud)
            if liner and liner(um, zm):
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
            for end, sign, keep in ((a, 1, o.get('skip') != 'a'), (b, -1, o.get('skip') != 'b')):
                if keep:
                    face.side(clay, role, end, -thick, 0.0, za, zb, sign)
                    if role == 'brick':                       # bed joints carry on round the reveal
                        for lo, hi in beds(za, zb):
                            face.side(clay, 'mortar', end + sign * JOINT, -thick, 0.0, lo, hi, sign)
    for ua, ub in pairwise(us):
        if a - 1e-9 <= ua and ub <= b + 1e-9:
            if o.get('skip') == 'a' and ua < a + thick - 1e-9:
                continue                                      # the corner: the other face's reveal already covers it
            face.flat(clay, role, ua, ub, -thick, 0.0, d, -1)
            face.flat(clay, floor, ua, ub, -thick, 0.0, c, 1)


def beds(za, zb):
    """The bed joints, 10 mm tall every course, that fall between za and zb."""
    k = max(1, math.floor(za / COURSE))
    while k * COURSE < zb - 1e-6:
        lo, hi = max(k * COURSE, za), min(k * COURSE + .010, zb)
        if hi - lo > 1e-4:
            yield lo, hi
        k += 1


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


def brick_wall(clay, face, u0, u1, z0, z1):
    """A plain brick face with its bed joints."""
    face.quad(clay, 'brick', u0, u1, 0.0, z0, z1)
    courses(clay, face, 'mortar', u0, u1, z0, z1, JOINT, COURSE, COURSE, .010)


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
                    face.quad(clay, 'mortar', a, b, proud + JOINT, lo, hi)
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
def facade(corner):
    """Brick over a concrete plinth, with two concrete string courses standing 30 mm proud
    and the roof slab's edge standing FASCIA_OUT proud, SLAB_OUT over the corner loggia."""
    def material(u, z):
        if z < PLINTH:
            return 'concrete', .03
        if BAND1 < z < FL1 or BAND2 < z < FL2:
            return 'concrete', .03
        if CEILING < z < EDGE:
            return 'concrete', SLAB_OUT if corner(u) else FASCIA_OUT
        return 'brick', 0.0
    return material


FRONT_MATERIAL = facade(lambda u: u > CX)
EAST_MATERIAL = facade(lambda u: u < CS)


def back_material(u, z):
    if z < PLINTH:
        return 'concrete', 0.0
    return 'brick', 0.0


def front_liner(u, z):
    if GROUND < z < BAND1:
        return L1 + WALL < u < WIDTH - WALL
    return in_level(z) and L1 + WALL < u < CX - WALL


def east_liner(u, z):
    if GROUND < z < BAND1:
        return WALL < u < Y0 - WALL
    return in_level(z) and CS + WALL < u < Y0 - WALL


def room_liner(lo, hi):
    return lambda u, z: in_level(z) and lo < u < hi


def walls(clay):
    zc = (PLINTH, GROUND, BAND1, FL1, BAND2, FL2, CEILING)
    front, east, back = OPENINGS['front'], OPENINGS['east'], OPENINGS['back']
    skin(clay, FRONT, 0.0, WIDTH, 0.0, EDGE, front, FRONT_MATERIAL, cuts=((L1 + WALL, CX - WALL, WIDTH - WALL), zc), liner=front_liner, heads=True)
    skin(clay, EAST, 0.0, DEPTH, 0.0, EDGE, east, EAST_MATERIAL, cuts=((WALL, CS + WALL, Y0 - WALL), zc), liner=east_liner, heads=True)
    skin(clay, BACK, 0.0, WIDTH, 0.0, EDGE, back, back_material, cuts=((RD + WALL, WIDTH - WALL), zc), liner=room_liner(RD + WALL, WIDTH - WALL))
    skin(clay, WEST, 0.0, DEPTH, 0.0, EDGE, [], back_material, cuts=((WALL, DEPTH - LD), zc), liner=room_liner(WALL, DEPTH - LD))
    for face, items in ((FRONT, front), (EAST, east), (BACK, back)):
        for o in items:
            if o['kind'] == 'void':
                continue
            frame(clay, face, o)
            if o['kind'] == 'window':
                face.box(clay, 'concrete', o['u'][0] - .05, o['u'][1] + .05, -.08, .05, o['z'][0] - .06, o['z'][0] + .005)   # sill
    # the corner post where the cafe glass turns the corner
    clay.box('frame', WIDTH - .12, WIDTH, 0.0, .12, GROUND, SHOP_TOP)
    # the roof slab's corner over the loggia, where the edges of the two faces meet
    o = SLAB_OUT
    clay.quad('concrete', (WIDTH, -o, CEILING), (WIDTH + o, -o, CEILING), (WIDTH + o, -o, EDGE), (WIDTH, -o, EDGE), facing=(0, -1, 0))
    clay.quad('concrete', (WIDTH + o, -o, CEILING), (WIDTH + o, 0.0, CEILING), (WIDTH + o, 0.0, EDGE), (WIDTH + o, -o, EDGE), facing=(1, 0, 0))
    clay.quad('concrete', (WIDTH, -o, EDGE), (WIDTH + o, -o, EDGE), (WIDTH + o, 0.0, EDGE), (WIDTH, 0.0, EDGE), facing=(0, 0, 1))
    clay.quad('concrete', (WIDTH, -o, CEILING), (WIDTH, 0.0, CEILING), (WIDTH + o, 0.0, CEILING), (WIDTH + o, -o, CEILING), facing=(0, 0, -1))
    side_panels(clay)
    signs(clay)
    mural(clay)


def side_panels(clay):
    """A blue-and-white tile panel under each upper window on the side street."""
    for c in SIDE_COLUMNS:
        for fl in (FL1, FL2):
            EAST.box(clay, 'tile', c - .50, c + .50, 0.0, .02, fl + PANEL[0], fl + PANEL[1])
            for z in (fl + PANEL[0] + .04, fl + PANEL[1] - .07):
                EAST.box(clay, 'tile_blue', c - .46, c + .46, .02, .027, z, z + .03)


def signs(clay):
    """Dark sign bands over the cultural centre and over the cafe on both its faces."""
    FRONT.box(clay, 'sign', CULTURAL[0] + .10, CULTURAL[1] - .10, 0.0, .05, SHOP_TOP + .05, BAND1 - .05)
    FRONT.box(clay, 'sign', CX + .60, CX + 2.40, 0.0, .05, SHOP_TOP + .05, BAND1 - .05)


MURAL_LAYERS = (.05, .06, .07, .08)       # proud of the brick: frame, field, figure, details on the figure


def mural(clay):
    """The azulejo panel: a dark blue frame with a pale ornament line, a pale field under a
    segmental arch, and a robed friar with a halo holding a book, with a lily stem."""
    x0, x1, z0, z1 = MURAL
    nf, nfield, nfig, ndet = MURAL_LAYERS
    FRONT.box(clay, 'tile_blue', x0, x1, 0.0, nf, z0, z1)

    def poly(role, n, points):
        clay.polygon(role, [FRONT.p(u, n, z) for u, z in points], facing=(0, -1, 0))

    def rect(role, n, u0, u1, za, zb):
        poly(role, n, [(u0, za), (u1, za), (u1, zb), (u0, zb)])

    # the ornament line just inside the frame's outer edge
    e, w = .05, .025
    for u0, u1, za, zb in ((x0 + e, x1 - e, z0 + e, z0 + e + w), (x0 + e, x1 - e, z1 - e - w, z1 - e),
                           (x0 + e, x0 + e + w, z0 + e + w, z1 - e - w), (x1 - e - w, x1 - e, z0 + e + w, z1 - e - w)):
        rect('tile', nfield, u0, u1, za, zb)
    # the field: a rectangle under a segmental arch
    f, rise = .16, .45
    half = (x1 - x0) / 2 - f
    radius = (half * half + rise * rise) / (2 * rise)
    cx, centre = (x0 + x1) / 2, z1 - f - radius
    sweep = math.asin(half / radius)
    arch = [(cx + radius * math.sin(t), centre + radius * math.cos(t)) for t in (sweep - 2 * sweep * k / 16 for k in range(17))]
    poly('tile', nfield, [(x0 + f, z0 + f), (x1 - f, z0 + f), *arch])
    for s in (-1, 1):                                                   # a rosette in each spandrel
        u, z = cx + s * (half - .05), z1 - f - .12
        poly('tile', nfield, [(u + .06 * math.cos(t), z + .06 * math.sin(t)) for t in (2 * math.pi * m / 8 for m in range(8))])
    # the friar: ground, robe, head and halo
    g = z0 + f + .30
    rect('tile_blue', nfig, x0 + f + .12, x1 - f - .12, g - .06, g)
    shoulder = g + 2.30
    robe = [(cx - .50, g), (cx + .50, g), (cx + .40, g + 1.00), (cx + .36, shoulder - .10), (cx + .26, shoulder + .05), (cx + .12, shoulder + .12),
            (cx - .12, shoulder + .12), (cx - .26, shoulder + .05), (cx - .36, shoulder - .10), (cx - .40, g + 1.00)]
    poly('tile_blue', nfig, robe)
    head = shoulder + .36
    poly('tile_blue', nfig, [(cx + .19 * math.cos(t), head + .23 * math.sin(t)) for t in (2 * math.pi * k / 14 for k in range(14))])
    halo = [(cx + .36 * math.cos(t), head + .04 + .36 * math.sin(t)) for t in (math.pi * (-.15 + 1.3 * k / 12) for k in range(13))]
    for (ua, za), (ub, zb) in pairwise(halo):
        poly('tile_blue', nfig, [(ua, za), (ub, zb), (ub + (ub - cx) * -.15, zb - (zb - head - .04) * .15), (ua + (ua - cx) * -.15, za - (za - head - .04) * .15)])
    # in pale tile over the robe: the cowl round his neck, the cord at his waist with its end
    # hanging at one side, and the open book he holds
    for a, b in (((cx - .27, shoulder + .03), (cx, shoulder - .26)), ((cx, shoulder - .26), (cx + .27, shoulder + .03))):
        poly('tile', ndet, [a, b, (b[0], b[1] - .045), (a[0], a[1] - .045)])
    rect('tile', ndet, cx - .30, cx + .30, g + 1.42, g + 1.47)
    rect('tile', ndet, cx - .17, cx - .13, g + .62, g + 1.42)
    rect('tile', ndet, cx - .19, cx - .11, g + .92, g + .99)
    poly('tile', ndet, [(cx + .06, g + 1.62), (cx + .58, g + 1.70), (cx + .58, g + 2.02), (cx + .06, g + 1.94)])
    rect('tile_blue', ndet + .005, cx + .31, cx + .33, g + 1.68, g + 1.97)
    # the lily stem rising past his shoulder on the other side, with three blossoms
    poly('tile_blue', nfig, [(cx - .34, g + 1.70), (cx - .30, g + 1.72), (cx - .64, g + 3.00), (cx - .68, g + 2.98)])
    for u, z in ((cx - .70, g + 3.06), (cx - .80, g + 2.80), (cx - .56, g + 2.68)):
        poly('tile_blue', nfig, [(u + (.09 if m % 2 == 0 else .035) * math.cos(t), z + (.09 if m % 2 == 0 else .035) * math.sin(t))
                                 for m, t in enumerate(math.pi / 2 + 2 * math.pi * k / 10 for k in range(10))])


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


def west_bay(clay):
    """The west bay, recessed LD on every floor: a shop front under two balconies. Each has
    brick sides with their joints, a concrete floor or deck and a soffit; the balconies have
    a tile band over glazed doors and a picket rail at the facade line."""
    back = Face((L0, LD), (1.0, 0.0))
    sides = (Face((L0, 0.0), (0.0, 1.0)), Face((L1, LD), (0.0, -1.0)))      # facing into the bay
    for k, (z0, z1) in enumerate(LEVELS):
        if k == 0:
            clay.quad('concrete', (L0, 0.0, z0), (L1, 0.0, z0), (L1, LD, z0), (L0, LD, z0), facing=(0, 0, 1))
            clay.quad('concrete', (L0, 0.0, 0.0), (L1, 0.0, 0.0), (L1, 0.0, z0), (L0, 0.0, z0), facing=(0, -1, 0))        # the step
        else:
            clay.quad('deck', (L0, 0.0, z0), (L1, 0.0, z0), (L1, LD, z0), (L0, LD, z0), facing=(0, 0, 1))
            clay.quad('concrete', (L0, 0.0, z0 - .25), (L1, 0.0, z0 - .25), (L1, 0.0, z0), (L0, 0.0, z0), facing=(0, -1, 0))      # slab edge
        clay.quad('concrete', (L0, 0.0, z1), (L0, LD, z1), (L1, LD, z1), (L1, 0.0, z1), facing=(0, 0, -1))
        for side in sides:
            brick_wall(clay, side, 0.0, LD, z0, z1)
        if k == 0:
            glazed_wall(clay, back, 0.0, L1 - L0, z0, z1)
            continue
        band = z1 - .45
        back.quad(clay, 'tile', 0.0, L1 - L0, 0.0, band, z1)
        back.box(clay, 'tile_blue', 0.0, L1 - L0, 0.0, .01, band + .02, band + .05)
        glazed_wall(clay, back, 0.0, L1 - L0, z0, band)
        picket_rail(clay, (L0 + .03, .04), (L1 - .03, .04), z0)


def corner_loggia(clay):
    """The corner loggia on both upper floors: an L-shaped balcony round a glazed corner
    room, the slabs standing SLAB_OUT beyond the facade with rails on both faces. A tile
    panel closes its west end; the room's glass runs along the front and turns down the
    side street ROOM_IN behind the face of the wall, to a short brick end wall."""
    front_back = Face((CX, CD), (1.0, 0.0))
    west_end = Face((CX, 0.0), (0.0, 1.0))
    north_end = Face((GX, CS), (1.0, 0.0))
    for z0, z1 in ((FL1, BAND2), (FL2, CEILING)):
        slab_bottom = z0 - .25
        # deck, slab edge and soffit: one L-shaped slab
        deck = [(CX, -SLAB_OUT), (WIDTH + SLAB_OUT, -SLAB_OUT), (WIDTH + SLAB_OUT, CS), (GX, CS), (GX, CD), (CX, CD)]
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
            ceil = [(CX, 0.0), (WIDTH, 0.0), (WIDTH, CS), (GX, CS), (GX, CD), (CX, CD)]
            clay.polygon('concrete', [(x, y, z1) for x, y in ceil[::-1]], facing=(0, 0, -1))
        # the brick west end of the loggia and the short brick end wall on the side street
        brick_wall(clay, west_end, 0.0, CD, z0, z1)
        brick_wall(clay, north_end, 0.0, ROOM_IN, z0, z1)
        # the back of the front strip: a tile panel, then the corner room's glass, which turns the corner
        front_back.quad(clay, 'tile', 0.0, GLAZED_FROM - CX, 0.0, z0, z1)
        for k in range(1, 6):
            front_back.box(clay, 'tile_blue', .08, GLAZED_FROM - CX - .08, 0.0, .01, z0 + k * (z1 - z0) / 6 - .015, z0 + k * (z1 - z0) / 6 + .015)
        glazed_wall(clay, front_back, GLAZED_FROM - CX, GX - CX, z0, z1)
        glazed_wall(clay, Face((GX, CD), (0.0, 1.0)), 0.0, CS - CD, z0, z1)
        clay.box('frame', GX - .06, GX + .06, CD - .06, CD + .06, z0, z1)            # corner post of the glazed room
        # rails on the slab edges, along the front and down the side
        e = .05
        picket_rail(clay, (CX + .03, -SLAB_OUT + e), (WIDTH + SLAB_OUT - e, -SLAB_OUT + e), z0)
        picket_rail(clay, (WIDTH + SLAB_OUT - e, -SLAB_OUT + e), (WIDTH + SLAB_OUT - e, CS - .03), z0)


def side_bay(clay):
    """The north end of the side street: a recessed residential entry under recessed
    balconies on both upper floors. Each has brick sides with joints, a floor or deck and a
    soffit, and a brick back wall with a door; the balconies have a solid guard at the face
    of the wall. The string courses carry on across the bay."""
    back = Face((WIDTH - RD, Y0), (0.0, 1.0))                 # facing the street; u = y - Y0
    sides = (Face((WIDTH, Y0), (-1.0, 0.0)), Face((WIDTH - RD, Y1), (1.0, 0.0)))     # facing into the bay
    for k, (z0, z1) in enumerate(LEVELS):
        floor = [(WIDTH - RD, Y0, z0), (WIDTH, Y0, z0), (WIDTH, Y1, z0), (WIDTH - RD, Y1, z0)]
        clay.quad('concrete' if k == 0 else 'deck', *floor, facing=(0, 0, 1))
        if k == 0:
            clay.quad('concrete', (WIDTH, Y0, 0.0), (WIDTH, Y1, 0.0), (WIDTH, Y1, z0), (WIDTH, Y0, z0), facing=(1, 0, 0))     # the step
        clay.quad('concrete', (WIDTH - RD, Y0, z1), (WIDTH - RD, Y1, z1), (WIDTH, Y1, z1), (WIDTH, Y0, z1), facing=(0, 0, -1))
        for side in sides:
            brick_wall(clay, side, 0.0, RD, z0, z1)
        door = BAY_DOORS[k]
        skin(clay, back, 0.0, Y1 - Y0, z0, z1, [door], lambda u, z: ('brick', 0.0), liner=lambda u, z: True)
        frame(clay, back, door)
        if k:
            clay.box('rail', WIDTH - .07, WIDTH - .03, Y0 + .02, Y1 - .02, z0, z0 + RAIL)       # the solid guard
            clay.box('rail', WIDTH - .09, WIDTH - .01, Y0 + .02, Y1 - .02, z0 + RAIL - .04, z0 + RAIL)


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


def plane_courses(clay, a, b, z0, z1, out):
    """Bed joints on a vertical brick face from plan point a to b, facing `out` (a plan unit vector)."""
    ox, oy = out[0] * JOINT, out[1] * JOINT
    for lo, hi in beds(z0, z1):
        clay.quad('mortar', (a[0] + ox, a[1] + oy, lo), (b[0] + ox, b[1] + oy, lo), (b[0] + ox, b[1] + oy, hi), (a[0] + ox, a[1] + oy, hi), facing=(out[0], out[1], 0))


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
    lift = .008                                                  # the tile pattern stands this far above the ledge

    def at(a, b, c, d, f, g):
        """The point a fraction f along the ledge and g up its slope."""
        lo = [a[i] + (b[i] - a[i]) * f for i in range(2)]
        hi = [d[i] + (c[i] - d[i]) * f for i in range(2)]
        return (lo[0] + (hi[0] - lo[0]) * g, lo[1] + (hi[1] - lo[1]) * g, EDGE + (ROOF - EDGE) * g + lift)

    for (a, b), (c, d), (fx, fy) in ledges:
        clay.polygon('ledge', [(*a, EDGE), (*b, EDGE), (*c, ROOF), (*d, ROOF)], facing=(fx * .3, fy * .3, 1))
        facing = (fx * .3, fy * .3, 1)
        for g in (.10, .48, .86):                                # dark blue lines along the ledge
            clay.quad('tile_blue', at(a, b, c, d, 0, g), at(a, b, c, d, 1, g), at(a, b, c, d, 1, g + .05), at(a, b, c, d, 0, g + .05), facing=facing)
        length = math.dist(a, b)
        count = round(length / .60)
        for k in range(1, count):                                # and across it, so it reads as tiles
            f, w = k / count, .025 / length
            clay.quad('tile_blue', at(a, b, c, d, f - w, .02), at(a, b, c, d, f + w, .02), at(a, b, c, d, f + w, .98), at(a, b, c, d, f - w, .98), facing=facing)
    # parapet: set back on the front and both sides, on the wall line at the back
    clay.box('brick', s, WIDTH - s, s, s + t, ROOF, PARAPET)                        # front
    clay.box('brick', WIDTH - s - t, WIDTH - s, s + t, DEPTH - t, ROOF, PARAPET)    # east
    clay.box('brick', s, s + t, s + t, DEPTH - t, ROOF, PARAPET)                    # west
    clay.box('brick', 0.0, WIDTH, DEPTH - t, DEPTH, EDGE, PARAPET)                  # back, on the back wall, over the ledges' ends
    for a, b, z0, out in (((s, s), (WIDTH - s, s), ROOF, (0, -1)), ((s + t, s + t), (WIDTH - s - t, s + t), ROOF, (0, 1)),
                          ((WIDTH - s, s), (WIDTH - s, DEPTH - t), ROOF, (1, 0)), ((WIDTH - s - t, s + t), (WIDTH - s - t, DEPTH - t), ROOF, (-1, 0)),
                          ((s, s), (s, DEPTH - t), ROOF, (-1, 0)), ((s + t, s + t), (s + t, DEPTH - t), ROOF, (1, 0)),
                          ((0.0, DEPTH), (WIDTH, DEPTH), EDGE, (0, 1)), ((s + t, DEPTH - t), (WIDTH - s - t, DEPTH - t), ROOF, (0, -1)),
                          ((0.0, DEPTH - t), (s, DEPTH - t), EDGE, (0, -1)), ((WIDTH - s, DEPTH - t), (WIDTH, DEPTH - t), EDGE, (0, -1)),
                          ((0.0, DEPTH - t), (0.0, DEPTH), EDGE, (-1, 0)), ((WIDTH, DEPTH - t), (WIDTH, DEPTH), EDGE, (1, 0))):
        plane_courses(clay, a, b, z0, PARAPET, out)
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
    skin(clay, house, 0.0, x1 - x0, ROOF, top - .25, [opening(door[0] - x0, door[1] - x0, ROOF, ROOF + 2.10, 'door')], back_material, thick=.25)
    house.box(clay, 'door', door[0] - x0 + .04, door[1] - x0 - .04, -.21, -.17, ROOF + .02, ROOF + 2.08)
    for face, length in ((Face((x1, y0), (0.0, 1.0)), y1 - y0), (Face((x1, y1), (-1.0, 0.0)), x1 - x0), (Face((x0, y1), (0.0, -1.0)), y1 - y0)):
        brick_wall(clay, face, 0.0, length, ROOF, top - .25)
    clay.box('concrete', x0 - .05, x1 + .05, y0 - .05, y1 + .05, top - .25, top)


# ---- site and rooms --------------------------------------------------------------
def site(clay):
    """Paving along the front and the side street."""
    clay.box('paving', -0.0, WIDTH + APRON, -APRON, 0.0, 0.0, .02)
    clay.box('paving', WIDTH, WIDTH + APRON, 0.0, DEPTH, 0.0, .02)


I0, I1, J0, J1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL      # the inner faces of the outer walls
GROUND_PLAN = [(L1 + WALL, J0), (I1, J0), (I1, Y0 - WALL), (XR, Y0 - WALL), (XR, J1), (I0, J1), (I0, LD), (L1 + WALL, LD)]
UPPER_PLAN = [(L1 + WALL, J0), (CX - WALL, J0), (CX - WALL, CD + WALL), (GLAZED_FROM, CD + WALL), (GLAZED_FROM, CD), (GX, CD),
              (GX, CS + WALL), (I1, CS + WALL), (I1, Y0 - WALL), (XR, Y0 - WALL), (XR, J1), (I0, J1), (I0, LD), (L1 + WALL, LD)]
# room faces of inner walls, each run from a to b with the room on its left (the plans run counter-clockwise)
GROUND_RUNS = [((I0, LD), (L0, LD)), ((L1, LD), (L1 + WALL, LD)), ((L1 + WALL, LD), (L1 + WALL, J0)),
               ((I1, Y0 - WALL), (XR, Y0 - WALL)), ((XR, Y0 - WALL), (XR, Y0)), ((XR, Y1), (XR, J1))]
UPPER_RUNS = GROUND_RUNS + [((CX - WALL, J0), (CX - WALL, CD + WALL)), ((CX - WALL, CD + WALL), (GLAZED_FROM, CD + WALL)),
                            ((GLAZED_FROM, CD + WALL), (GLAZED_FROM, CD)), ((GX, CS), (GX, CS + WALL)), ((GX, CS + WALL), (I1, CS + WALL))]


def rooms(clay):
    """Floors, ceilings, the room faces of the inner walls round the loggias and bays, and
    partitions, so every opening has a room behind it. No room face meets an outside
    surface: each stops at the inner plane of the wall it lines."""
    for k, (z0, z1) in enumerate(LEVELS):
        plan, runs = (GROUND_PLAN, GROUND_RUNS) if k == 0 else (UPPER_PLAN, UPPER_RUNS)
        clay.polygon('floor', [(x, y, z0 + (.01 if k == 0 else 0.0)) for x, y in plan], facing=(0, 0, 1))
        clay.polygon('interior', [(x, y, z1) for x, y in plan[::-1]], facing=(0, 0, -1))
        for a, b in runs:
            clay.quad('interior', (*a, z0), (*b, z0), (*b, z1), (*a, z1), facing=(a[1] - b[1], b[0] - a[0], 0))
        for x0, x1, y0, y1, level in PARTITIONS:
            if (level == 'ground') == (k == 0):
                clay.box('interior', x0, x1, y0, y1, z0, z1)


def build():
    clay = Clay()
    walls(clay)
    west_bay(clay)
    corner_loggia(clay)
    side_bay(clay)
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
           'loggia_close', 'corner_close', 'side_bay_close', 'entrance_contact', 'cafe_contact', 'roof_contact', 'match_front', 'match_oblique', 'match_top')


def entrances():
    """Every door, measured from the model's own numbers (authoring frame)."""
    side_door = BAY_DOORS[0]
    back = next(o for o in OPENINGS['back'] if o['kind'] == 'door')
    return [
        {'kind': 'cultural centre doors', 'facade': 'street', 'centre_xy_m': [round(sum(CULTURAL) / 2, 3), 0.0], 'route_direction': [0, -1],
         'clear_width_m': round(CULTURAL[1] - CULTURAL[0] - .30, 2), 'door_height_m': round(2.35 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'a pair of glazed doors under a transom; one 0.15 m step up from the paving'},
        {'kind': 'cafe doors', 'facade': 'street corner', 'centre_xy_m': [round(CX + .70, 3), 0.0], 'route_direction': [0, -1],
         'clear_width_m': .90, 'door_height_m': round(2.30 - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': 'the westmost bay of the corner shop front'},
        {'kind': 'residential door', 'facade': 'east (side street)', 'centre_xy_m': [round(WIDTH - RD, 3), round(Y0 + sum(side_door['u']) / 2, 3)], 'route_direction': [1, 0],
         'clear_width_m': round(side_door['u'][1] - side_door['u'][0] - .30, 2), 'door_height_m': round(side_door['transom'] - GROUND, 2), 'threshold_top_m': GROUND, 'rise_m': GROUND,
         'note': f'the door to the stair for the flats above, at the back of a recessed entry {RD} m deep at the north end of the side street'},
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
                             'stair_house_top': STAIR_HOUSE[4], 'roof_slab_edge': round(EDGE - CEILING, 3), 'corner_room_glass_x': [GLAZED_FROM, GX],
                             'side_bay_y': [Y0, Y1], 'side_bay_depth': RD},
            'storeys': 3, 'storey_policy': 'fixed_authored_assembly', 'dwellings': 'flats on the two upper floors (count not shown)',
            'scale_basis': ('No image carries a scale. One pinhole camera per image was fitted by least squares to 11 points in the street view and 15 in '
                            'the oblique, sharing one set of block dimensions and three side-street tile panels seen in both, with the upper floor-to-floor '
                            'height taken as 3.1 m (RMS 17.0 px and 9.9 px). The fit holds the depth only loosely; the depth is set at 14 m from the roof view, '
                            'whose tilt is measured from the front face it shows.'),
            'source_measurements': {
                'front': ['Street view from across the street, south-east of the corner, a little above eye level.',
                          'West bay: a brick pier, then recessed balconies on both upper floors with picket rails at the facade line, a tile band over glazed doors, and a glazed shop front recessed under them.',
                          'Middle: a tall azulejo panel of a robed friar with a halo holding a book, a lily stem beside him, under an arched field in an ornamented dark blue frame, across both upper floors; the cultural centre doors below under a sign band.',
                          'Corner: on both upper floors a loggia wraps the corner round a glazed room, with a tile panel about 1.5 m wide at its west end; the room has three wide panes on the front and its glass turns the corner behind the side rail. Slabs stand a little proud with picket rails; the roof slab caps it. The cafe shop front wraps the corner below.',
                          'At the corner, measured on the slab edges themselves: deck to deck 172 px for 3.1 m; the upper deck to the roof slab underside 175 px and to its top 193 px. The roof slab is about 0.3 m thick, its underside about 3.15 m above the upper floor.',
                          'Two concrete string courses at the upper floors and a concrete plinth.',
                          'Side street: three bays of tall windows on both upper floors with a tile panel under each, then a recessed bay with solid guards on both upper floors over a recessed entry, then an end pier; shop fronts below the window bays.'],
                'oblique': ['High view from the south-east over the corner.',
                            'The roof edge is a tiled ledge sloping up from the facade top to a brick parapet set back about 0.7 m, on the front and the side street.',
                            'A brick stair house with a door stands on the roof toward the back and west, with condensing units beside it.',
                            'The corner room\'s front glass ends behind the rail corner, about 0.7 m in from the side street face; the tile panel west of it is about 1.5 m wide.',
                            'Along the side street: three tile panels, then the recessed bay (about y 11.9 to 13.5 m) and an end pier.'],
                'top': ['Steep view from above, street at the bottom. The tile band runs round the front and both sides; the parapet at the back stands on the wall line.',
                        'The stair house is a box toward the back left; two condensing units in front of it and two east of it.']},
            'source_conflicts': [
                'Catalogue text. It describes a narrow triplex about 8 by 12 m with exterior wrought-iron spiral stairs, an awning and bistro tables. All three images show a three-storey corner block about 14 m wide with recessed balconies, a tile mural and a corner loggia, and no exterior stair. The images govern.',
                'Scale. With 3.1 m storeys the people in the street view stand about 2.2 m tall; the storey heights govern.',
                'Width. The catalogue allows at most 10 m of frontage; the fit gives 14.2 m. The images govern.',
                'Depth. The two fitted cameras hold the depth only loosely (12.8 to 20 m fit almost equally well). The roof view, corrected for its tilt, gives about 14 m; built 14 m.',
                'Roof slab. The v005 review read the slab top at about 9.85 m; measured on the corner slab edges in the street view it is about 10.0 m, with its underside about 9.65 m. Built 9.65 to 9.95 m, with the ledge and parapet lowered 0.3 m to match. The v006 review matched like edges (the 193 px top also takes in the dark joint and part of the ledge) and puts the slab at about 9.50 to 9.75 m, about 0.2 m lower than built; it graded that optional (MEV6-P2-02).'],
            'hidden_assumptions': [
                'The west face is a blank brick party wall: in every image a lower building stands against it.',
                'The back face is inferred: four window columns on the upper floors, a service door and windows below.',
                'Interiors are schematic: the cafe and the cultural centre on the ground floor, flats above.',
                'People, planting beds, the bench, the street and the neighbours belong to the site; only the paving along the front and side is modelled.']},
        'roof_contract': {'form': 'flat roof behind a set-back brick parapet, a tiled ledge on the front and both sides, a stair house and condensing units',
                          'weathering': 'one closed roof; the ledge drains outward over the roof slab\'s edge'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed joints are thin geometry strips on every brick face, reveal and parapet; the azulejo pattern is reduced to pale tile with dark blue lines, and the mural to a framed friar silhouette with a book and lilies'},
        'identity_contract': ['three-storey buff-brick corner block with concrete string courses', 'tall blue-and-white tile mural of a robed friar across the upper floors',
                              'recessed balconies in the west bay over a recessed shop front', 'corner loggia on both upper floors round a glazed corner room, with picket rails',
                              'three window bays and a recessed bay over a recessed entry along the side street',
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
