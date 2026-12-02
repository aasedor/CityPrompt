"""Build the Junction Converted Industrial Loft, Classic Red-Brick Factory Conversion, as an
RLASM 6.1 architectural-clay GLB.

Exact variant: `junction_converted_industrial_loft` / `classic_red_brick_factory` (variant 0).
The three locked images show a three-storey red-brick factory on a corner: six bays along the
street and seven along the side street between brick pilasters, segmental-arched openings on
the ground floor with glazed steel doors in two of them, large steel multi-pane windows above
with brick lintels and stone sills, a corbelled brick frieze under a stone coping, and on the
roof a light grey addition with a heavy-timber pergola over a deck in front of it and a
mechanical enclosure beside it. The model is plain constructive geometry written with the
shared `clay_kit`.

    python3 tools/catalogue_junction_loft_pilot/build.py --output <new directory> --version <n>

The output directory must not exist: RLASM never overwrites a candidate. The GLB, its
renders and boards are review material and stay outside Git until a person activates them.

Frame: x east along the street front, y north from the street toward the back, z up,
metres. The side street runs along the east side (x = WIDTH). Grade is z = 0; the face of
the brick is y = 0.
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

SLUG = 'junction-red-brick-loft'
ARCHETYPE, VARIANT, INDEX = 'junction_converted_industrial_loft', 'classic_red_brick_factory', 0
TITLE = 'Classic Red-Brick Factory Conversion'
SOURCE_DIR = 'frontend/public/archetypes/buildings/junction-converted-industrial-loft'
SOURCES = {'front': f'variant_{INDEX}.png', 'oblique': f'variant_{INDEX}_angle_60.jpg', 'top': f'variant_{INDEX}_angle_90.jpg'}

# ---- measured contract (metres) ------------------------------------------------
WIDTH, DEPTH = 36.00, 28.50      # street front by depth along the side street
WALL = .45                       # load-bearing brick
GROUND = .15
FL2, FL3 = 5.20, 9.60            # upper floors
ROOF = 13.95                     # roof deck
WALL_TOP = 14.65                 # parapet brick top; the stone coping sits on it
COPING = 14.75
PLINTH = .30
CORBEL = ((13.70, 13.95, .04), (13.95, 14.20, .08), (14.20, 14.45, .12))   # stepped brick courses: bottom, top, how far proud
PILASTER = (1.00, .15)           # width, how far proud
FRONT_PIERS = (.5, 6.0, 12.0, 18.0, 24.0, 30.0, 35.5)
EAST_PIERS = (.5, 4.5, 8.5, 12.5, 16.5, 20.5, 24.5, 28.0)
FRONT_W, EAST_W, BACK_W = 4.20, 2.00, 3.20     # opening widths
GROUND_WIN = (1.75, 4.25, .60)                 # ground-floor sill, arch spring and arch rise
UPPER = ((6.15, 9.20), (10.40, 13.20))         # upper windows: sill and head on floors 2 and 3
FRONT_DOORS = (1, 4)                           # bays with glazed doors under their arches
EAST_DOORS = (2, 5)
LOADING = 2                                    # back bay with the loading door
ADDITION = (3.20, 28.00, 16.50, 25.90, 3.60)   # rooftop addition: x from, x to, y from, y to, height
PERGOLA = (2.60, 28.60, 9.70, 16.50, 3.00)     # x from, x to, y from (front), y to (the addition), post height
MECH = (29.20, 31.90, 10.00, 20.00, 3.40)
APRON = 2.00
COURSE = .076
BRICK = .20

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b3aea4', 'module': 'site paving'},
    'stone': {'colour': '#cfc6b6', 'module': 'plinth, sills and coping'},
    'brick': {'colour': '#8e4431', 'module': 'red brick'},
    'brick_dark': {'colour': '#6e3326', 'module': 'arches, lintels and corbels'},
    'mortar': {'colour': '#a99485', 'module': 'red brick'},
    'steel': {'colour': '#34322e', 'module': 'steel windows and doors', 'roughness': .5},
    'timber': {'colour': '#ba8a52', 'module': 'pergola and deck guard'},
    'deck': {'colour': '#a37d55', 'module': 'roof deck'},
    'panel': {'colour': '#c3c5c5', 'module': 'rooftop addition', 'roughness': .5},
    'panel_dark': {'colour': '#8b8f92', 'module': 'mechanical enclosure', 'roughness': .5},
    'roofing': {'colour': '#d3d1cc', 'module': 'roof membrane'},
    'equipment': {'colour': '#dcdbd6', 'module': 'condensing units', 'roughness': .5},
    'beam': {'colour': '#9c7445', 'module': 'interior timber frame'},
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
        clay.quad(role, self.p(u, n0, z0), self.p(u, n1, z0), self.p(u, n1, z1), self.p(u, n0, z1),
                  facing=(self.a[0] * sign, self.a[1] * sign, 0.0))

    def flat(self, clay, role, u0, u1, n0, n1, z, sign):
        clay.quad(role, self.p(u0, n0, z), self.p(u1, n0, z), self.p(u1, n1, z), self.p(u0, n1, z), facing=(0.0, 0.0, float(sign)))

    def box(self, clay, role, u0, u1, n0, n1, z0, z1):
        a, b = self.p(u0, n0, z0), self.p(u1, n1, z1)
        clay.box(role, a[0], b[0], a[1], b[1], z0, z1)

    def poly(self, clay, role, pts, n, sign=1):
        """A planar polygon in the face, from (u, z) points, `n` out from it."""
        ring = [self.p(u, n, z) for u, z in pts]
        clay.polygon(role, ring, facing=(self.out[0] * sign, self.out[1] * sign, 0.0))


FRONT = Face((0.0, 0.0), (1.0, 0.0))            # u = x
EAST = Face((WIDTH, 0.0), (0.0, 1.0))           # u = y
BACK = Face((WIDTH, DEPTH), (-1.0, 0.0))        # u = WIDTH - x
WEST = Face((0.0, DEPTH), (0.0, -1.0))          # u = DEPTH - y: the party wall


# ---- openings -------------------------------------------------------------------
def opening(u0, u1, z0, z1, kind, **extra):
    return {'u': (u0, u1), 'z': (z0, z1), 'kind': kind, **extra}


def bay_centres(piers):
    return [(a + b) / 2 for a, b in pairwise(piers)]


def arched(c, w, z0, kind):
    _, spring, rise = GROUND_WIN
    return opening(c - w / 2, c + w / 2, z0, spring + rise + .05, kind, arch=(spring, rise))


def make_openings():
    front, east, back = [], [], []
    for k, c in enumerate(bay_centres(FRONT_PIERS)):
        front.append(arched(c, FRONT_W, GROUND if k in FRONT_DOORS else GROUND_WIN[0], 'door' if k in FRONT_DOORS else 'window'))
        for sill, head in UPPER:
            front.append(opening(c - FRONT_W / 2, c + FRONT_W / 2, sill, head, 'window', centre=c))
    for k, c in enumerate(bay_centres(EAST_PIERS)):
        if k in EAST_DOORS:
            east.append(opening(c - EAST_W / 2, c + EAST_W / 2, GROUND, 3.60, 'door', centre=c))
        else:
            east.append(opening(c - EAST_W / 2, c + EAST_W / 2, GROUND_WIN[0], GROUND_WIN[1], 'window', centre=c))
        for sill, head in UPPER:
            east.append(opening(c - EAST_W / 2, c + EAST_W / 2, sill, head, 'window', centre=c))
    for k, c in enumerate(bay_centres(FRONT_PIERS)):
        u = WIDTH - c
        if k == LOADING:
            back.append(opening(u - 1.80, u + 1.80, GROUND, 4.15, 'loading'))
        else:
            back.append(opening(u - BACK_W / 2, u + BACK_W / 2, GROUND_WIN[0], GROUND_WIN[1], 'window', centre=u))
        for sill, head in UPPER:
            back.append(opening(u - BACK_W / 2, u + BACK_W / 2, sill, head, 'window', centre=u))
    return {'front': front, 'east': east, 'back': back, 'west': []}


OPENINGS = make_openings()


def inside(o, u, z):
    (a, b), (c, d) = o['u'], o['z']
    return a - 1e-9 <= u <= b + 1e-9 and c - 1e-9 <= z <= d + 1e-9


def skin(clay, face, u0, u1, z0, z1, openings, material, cuts=((), ()), inner=(None, None), thick=WALL, inner_u=None, heads_below=0.0):
    """One wall as a grid of faces. `material(u, z)` gives (role, proud) for the outer face of
    each cell. Every cell edge is shared with its neighbour, so no hairline shows. Openings
    get reveals of the wall's own thickness; an arched one stops its side reveals at the
    spring, and arch() builds the rest. Brick gets mortar bed joints, and head joints below
    `heads_below` (the storey a passer-by sees close)."""
    iu0, iu1 = inner_u or (u0, u1)
    us = sorted({u0, u1, *(v for o in openings for v in o['u']), *(v for v in (*cuts[0], iu0, iu1) if u0 < v < u1)})
    zs = sorted({z0, z1, *(v for o in openings for v in o['z']), *(o['arch'][0] for o in openings if 'arch' in o),
                 *(v for v in (*cuts[1], *(w for w in inner if w is not None)) if z0 < v < z1)})
    zi0, zi1 = inner[0] if inner[0] is not None else z0, inner[1] if inner[1] is not None else z1
    for ua, ub in pairwise(us):
        for za, zb in pairwise(zs):
            um, zm = (ua + ub) / 2, (za + zb) / 2
            if any(inside(o, um, zm) for o in openings):
                continue
            role, proud = material(um, zm)
            if role is None:
                continue
            face.quad(clay, role, ua, ub, proud, za, zb)
            if role == 'brick':
                courses(clay, face, 'mortar', ua, ub, za, zb, proud + .003, COURSE, COURSE, .010)
                if zb <= heads_below + 1e-9:
                    head_joints(clay, face, ua, ub, za, zb, proud)
            if zi0 - 1e-9 <= za and zb <= zi1 + 1e-9 and iu0 - 1e-9 <= ua and ub <= iu1 + 1e-9:
                face.quad(clay, 'interior', ua, ub, -thick, za, zb, sign=-1)
    for o in openings:
        reveal(clay, face, o, us, zs, thick)
        if 'arch' in o:
            arch(clay, face, o, thick)


def reveal(clay, face, o, us, zs, thick):
    (a, b), (c, d) = o['u'], o['z']
    top = o['arch'][0] if 'arch' in o else d
    for za, zb in pairwise(zs):
        if c - 1e-9 <= za and zb <= top + 1e-9:
            face.side(clay, 'brick', a, -thick, 0.0, za, zb, 1)
            face.side(clay, 'brick', b, -thick, 0.0, za, zb, -1)
    for ua, ub in pairwise(us):
        if a - 1e-9 <= ua and ub <= b + 1e-9:
            if 'arch' not in o:
                face.flat(clay, 'brick', ua, ub, -thick, 0.0, d, -1)
            face.flat(clay, 'stone' if o['kind'] == 'window' else 'paving', ua, ub, -thick, 0.0, c, 1)


def arc(o, steps=12):
    """The segmental arch over an opening, as points from its west springing to its east."""
    (a, b), _ = o['u'], o['z']
    spring, rise = o['arch']
    half = (b - a) / 2
    radius = (half * half + rise * rise) / (2 * rise)
    cz = spring + rise - radius
    t0 = math.atan2(spring - cz, half)
    cu = (a + b) / 2
    return [(cu + radius * math.cos(math.pi - t0 - (math.pi - 2 * t0) * k / steps), cz + radius * math.sin(math.pi - t0 - (math.pi - 2 * t0) * k / steps))
            for k in range(steps + 1)], (cu, cz, radius, t0)


def arch(clay, face, o, thick):
    """Brick fills the opening's head outside the arch, its underside follows the arch
    through the wall, and a rowlock ring of darker brick stands 15 mm proud round it."""
    (a, b), (_, d) = o['u'], o['z']
    pts, (cu, cz, radius, _) = arc(o)
    face.poly(clay, 'brick', pts + [(b, d), (a, d)], 0.0)
    face.poly(clay, 'interior', (pts + [(b, d), (a, d)])[::-1], -thick, sign=-1)
    for (ua, za), (ub, zb) in pairwise(pts):
        mu, mz = (ua + ub) / 2, (za + zb) / 2
        inward = (cu - mu, 0.0, cz - mz)
        clay.quad('brick', face.p(ua, 0.0, za), face.p(ub, 0.0, zb), face.p(ub, -thick, zb), face.p(ua, -thick, za),
                  facing=(face.a[0] * inward[0], face.a[1] * inward[0], inward[2]))
    ring = .23
    outer = [(cu + (radius + ring) * math.cos(math.atan2(z - cz, u - cu)), cz + (radius + ring) * math.sin(math.atan2(z - cz, u - cu))) for u, z in pts]
    for k in range(len(pts) - 1):
        face.poly(clay, 'brick_dark', [pts[k], pts[k + 1], outer[k + 1], outer[k]], .015)
    for (ua, za), (ub, zb) in pairwise(outer):                    # the ring's outer edge
        mu, mz = (ua + ub) / 2, (za + zb) / 2
        clay.quad('brick_dark', face.p(ua, 0.0, za), face.p(ub, 0.0, zb), face.p(ub, .015, zb), face.p(ua, .015, za),
                  facing=(face.a[0] * (mu - cu), face.a[1] * (mu - cu), mz - cz))
    for (ua, za), (ub, zb) in pairwise(pts):                      # and its inner edge, over the opening
        mu, mz = (ua + ub) / 2, (za + zb) / 2
        clay.quad('brick_dark', face.p(ua, 0.0, za), face.p(ua, .015, za), face.p(ub, .015, zb), face.p(ub, 0.0, zb),
                  facing=(face.a[0] * (cu - mu), face.a[1] * (cu - mu), cz - mz))


def courses(clay, face, role, ua, ub, za, zb, n, start, pitch, height):
    k = math.floor((za - start) / pitch)
    while True:
        z = round(start + k * pitch, 6)
        if z >= zb - 1e-6:
            break
        lo, hi = max(z, za), min(z + height, zb)
        if hi - lo > 1e-4 and z > start - 1e-9:
            face.quad(clay, role, ua, ub, n, lo, hi)
        k += 1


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


# ---- steel windows and doors -------------------------------------------------------
MUNTIN, LITE_W, LITE_H = .03, .55, .50


def steel(clay, face, o, inset=.14):
    """A steel window set back in its reveal: a perimeter frame, a heavy central mullion on
    the wide windows, a grid of muntins making lites about 0.55 by 0.5 m, and glass. Under
    an arch the grid runs up into the fanlight, each muntin stopping at the arch."""
    (a, b), (c, d) = o['u'], o['z']
    n0, n1 = -inset - .06, -inset
    top = o['arch'][0] if 'arch' in o else d
    w = .06
    face.box(clay, 'steel', a + .0005, a + w, n0, n1, c + .0005, top)
    face.box(clay, 'steel', b - w, b - .0005, n0, n1, c + .0005, top)
    face.box(clay, 'steel', a + w, b - w, n0, n1, c + .0005, c + w)
    face.box(clay, 'steel', a + w, b - w, n0, n1, top - w / 2, top + w / 2)       # head, or transom at the springing
    if 'arch' in o:
        pts, (cu, cz, radius, _) = arc(o)
        for (ua, za), (ub, zb) in pairwise(pts):
            along_box(clay, 'steel', face.p(ua, (n0 + n1) / 2, za - .03), face.p(ub, (n0 + n1) / 2, zb - .03), .06, .03, .03)
        face.poly(clay, 'glass', [(u, z - .03) for u, z in pts], (n0 + n1) / 2)

        def head(u):
            return cz + math.sqrt(max(radius * radius - (u - cu) ** 2, 0.0)) - .06
    else:
        def head(u):
            return top - w / 2
    face.quad(clay, 'glass', a + w, b - w, (n0 + n1) / 2, c + w, top - w / 2)
    span = b - a - 2 * w
    cols = max(2, round(span / LITE_W))
    mid = cols // 2 if o['kind'] == 'window' and span > 3 else None
    for k in range(1, cols):
        u = a + w + span * k / cols
        half = .05 if k == mid else MUNTIN / 2
        face.box(clay, 'steel', u - half, u + half, n0 + .005, n1 - .005, c + w, head(u))
    rows = max(1, round((top - c - 2 * w) / LITE_H))
    for k in range(1, rows):
        z = c + w + (top - c - 2 * w) * k / rows
        face.box(clay, 'steel', a + w, b - w, n0 + .005, n1 - .005, z - MUNTIN / 2, z + MUNTIN / 2)


def door_leaves(clay, face, o, leaf=2.40):
    """A pair of glazed steel doors in the middle of a door opening, heavier stiles and a
    threshold; the rest of the opening is the window grid either side."""
    (a, b), (c, _) = o['u'], o['z']
    cu = (a + b) / 2
    n = -.14 - .03
    for u in (cu - leaf / 2, cu, cu + leaf / 2):
        face.box(clay, 'steel', u - .05, u + .05, n - .05, n + .05, c, c + 2.40)
    face.box(clay, 'steel', cu - leaf / 2, cu + leaf / 2, n - .05, n + .05, c + 2.35, c + 2.45)
    face.box(clay, 'steel', cu - leaf / 2, cu + leaf / 2, n - .05, n + .05, c + .85, c + .95)                 # push bar
    face.box(clay, 'stone', a - .02, b + .02, -WALL, .05, c - .02, c + .005)


def loading_door(clay, face, o):
    """A steel roll-up door on the loading bay, its slats lines 0.2 m apart."""
    (a, b), (c, d) = o['u'], o['z']
    n = -.30
    face.quad(clay, 'steel', a, b, n, c, d)
    z = c + .20
    while z < d - .05:
        face.box(clay, 'panel_dark', a + .02, b - .02, n, n + .01, z - .01, z + .01)
        z += .20
    face.box(clay, 'stone', a - .02, b + .02, -WALL, .05, c - .02, c + .005)


# ---- walls -----------------------------------------------------------------------
def wall_material(u, z):
    if z < PLINTH:
        return 'stone', .03
    return 'brick', 0.0


def walls(clay):
    cuts = (PLINTH, FL2, FL3, ROOF)
    front, east, back = OPENINGS['front'], OPENINGS['east'], OPENINGS['back']
    skin(clay, FRONT, 0.0, WIDTH, 0.0, WALL_TOP, front, wall_material, cuts=((), cuts), inner=(GROUND, ROOF - .40), inner_u=(WALL, WIDTH - WALL), heads_below=FL2)
    skin(clay, EAST, 0.0, DEPTH, 0.0, WALL_TOP, east, wall_material, cuts=((), cuts), inner=(GROUND, ROOF - .40), inner_u=(WALL, DEPTH - WALL), heads_below=FL2)
    skin(clay, BACK, 0.0, WIDTH, 0.0, WALL_TOP, back, wall_material, cuts=((), cuts), inner=(GROUND, ROOF - .40), inner_u=(WALL, WIDTH - WALL))
    skin(clay, WEST, 0.0, DEPTH, 0.0, WALL_TOP, [], wall_material, cuts=((), cuts))
    for face, items in ((FRONT, front), (EAST, east), (BACK, back)):
        for o in items:
            if o['kind'] == 'loading':
                loading_door(clay, face, o)
                continue
            steel(clay, face, o)
            if o['kind'] == 'door':
                door_leaves(clay, face, o, leaf=2.40 if 'arch' in o else 1.60)
            else:
                (a, b), (c, d) = o['u'], o['z']
                face.box(clay, 'stone', a - .08, b + .08, -.06, .07, c - .09, c + .002)                 # sill
            if 'arch' not in o and o['z'][1] < ROOF:
                (a, b), (_, d) = o['u'], o['z']
                face.box(clay, 'brick_dark', a - .06, b + .06, 0.0, .012, d, d + .26)               # soldier-course lintel
    pilasters(clay)
    corbels(clay)


def brick_block(clay, x0, x1, y0, y1, z0, z1, skip=()):
    """A brick box with a mortar bed joint at each course on its four sides, 3 mm proud;
    `skip` names sides that stand against a wall ('s', 'n', 'w', 'e')."""
    clay.box('brick', x0, x1, y0, y1, z0, z1)
    e = .003
    k = math.ceil(z0 / COURSE)
    while k * COURSE + .010 < z1 - 1e-6:
        lo, hi = k * COURSE, k * COURSE + .010
        if lo > z0 + 1e-6:
            for side, quad, f in (('s', ((x0, y0 - e), (x1, y0 - e)), (0, -1, 0)), ('n', ((x1, y1 + e), (x0, y1 + e)), (0, 1, 0)),
                                  ('w', ((x0 - e, y1), (x0 - e, y0)), (-1, 0, 0)), ('e', ((x1 + e, y0), (x1 + e, y1)), (1, 0, 0))):
                if side in skip:
                    continue
                (ax, ay), (bx, by) = quad
                clay.quad('mortar', (ax, ay, lo), (bx, by, lo), (bx, by, hi), (ax, ay, hi), facing=f)
        k += 1


def pilasters(clay):
    """Brick pilasters at every pier, from the plinth to the corbelled frieze; the corner
    piers wrap the corner. Each carries the wall's bed joints."""
    w, out = PILASTER
    z0, z1 = PLINTH, CORBEL[0][0]
    for x in FRONT_PIERS[1:-1]:
        brick_block(clay, x - w / 2, x + w / 2, -out, 0.0, z0, z1, skip='n')
    brick_block(clay, 0.0, w, -out, 0.0, z0, z1, skip='n')                    # west end of the front
    brick_block(clay, WIDTH - w, WIDTH + out, -out, w, z0, z1)                 # south-east corner, both faces
    for y in EAST_PIERS[1:-1]:
        brick_block(clay, WIDTH, WIDTH + out, y - w / 2, y + w / 2, z0, z1, skip='w')
    brick_block(clay, WIDTH, WIDTH + out, DEPTH - w, DEPTH, z0, z1, skip='w')    # north end of the side
    back = out * .6
    for x in FRONT_PIERS[1:-1]:                                               # back pilasters, inferred
        brick_block(clay, x - w / 2, x + w / 2, DEPTH, DEPTH + back, z0, z1, skip='s')


def corbels(clay):
    """The corbelled frieze: three courses stepping out under the parapet on the street, the
    side street and the back, and the stone coping over the wall."""
    for z0, z1, out in CORBEL:
        clay.box('brick_dark', 0.0, WIDTH + out, -out, 0.0, z0, z1)                 # front
        clay.box('brick_dark', WIDTH, WIDTH + out, 0.0, DEPTH + out, z0, z1)          # east
        clay.box('brick_dark', 0.0, WIDTH, DEPTH, DEPTH + out, z0, z1)                # back
    c = .05
    clay.box('stone', -c, WIDTH + c, -c, WALL + c, WALL_TOP, COPING)
    clay.box('stone', WIDTH - WALL - c, WIDTH + c, WALL + c, DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WALL + c, WALL + c, DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WIDTH + c, DEPTH - WALL - c, DEPTH + c, WALL_TOP, COPING)


# ---- roof ------------------------------------------------------------------------
def along_box(clay, role, a, b, width, below, above):
    axis = unit(sub(b, a))
    across = unit(cross(axis, (0.0, 0.0, 1.0))) if abs(axis[2]) < .999 else (1.0, 0.0, 0.0)
    up = cross(across, axis)
    corners = []
    for p in (a, b):
        for s in (-1, 1):
            for t in (-below, above):
                corners.append(tuple(r6(p[i] + across[i] * s * width / 2 + up[i] * t) for i in range(3)))
    (a0, a1, a2, a3, b0, b1, b2, b3) = corners
    middle = tuple((a[i] + b[i]) / 2 + up[i] * (above - below) / 2 for i in range(3))
    for quad in ((a0, a1, a3, a2), (b0, b2, b3, b1), (a0, b0, b1, a1), (a2, a3, b3, b2), (a1, b1, b3, a3), (a0, a2, b2, b0)):
        facing = sub(tuple(sum(p[i] for p in quad) / 4 for i in range(3)), middle)
        clay.quad(role, *quad, facing=facing)


def roof(clay):
    """The membrane, the parapet's inner faces, the rooftop addition, the pergola over its
    deck, the mechanical enclosure and two condensing units."""
    i0, i1, j0, j1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
    clay.quad('roofing', (i0, j0, ROOF), (i1, j0, ROOF), (i1, j1, ROOF), (i0, j1, ROOF), facing=(0, 0, 1))
    for (ax, ay), (bx, by), f in (((i0, j0), (i1, j0), (0, 1, 0)), ((i1, j0), (i1, j1), (-1, 0, 0)), ((i1, j1), (i0, j1), (0, -1, 0)), ((i0, j1), (i0, j0), (1, 0, 0))):
        clay.quad('brick', (ax, ay, ROOF), (bx, by, ROOF), (bx, by, WALL_TOP), (ax, ay, WALL_TOP), facing=f)
    addition(clay)
    pergola(clay)
    x0, x1, y0, y1, h = MECH
    clay.box('panel_dark', x0, x1, y0, y1, ROOF, ROOF + h)
    face = Face((x0, y1), (0.0, -1.0))                                  # louvres on the west face
    z = ROOF + .6
    while z < ROOF + h - .5:
        face.box(clay, 'steel', .6, y1 - y0 - .6, 0.0, .02, z, z + .03)
        z += .12
    for x in (29.70, 31.20):
        clay.box('equipment', x - .45, x + .45, 20.50, 21.30, ROOF, ROOF + .85)
        clay.box('steel', x - .32, x + .32, 20.49, 20.50, ROOF + .15, ROOF + .70)


def addition(clay):
    """The rooftop addition: light grey panels, a glazed south wall behind the pergola, a
    flat roof with an edge."""
    x0, x1, y0, y1, h = ADDITION
    top = ROOF + h
    south = Face((x0, y0), (1.0, 0.0))
    o = opening(.40, x1 - x0 - .40, .25, h - .45, 'glazing')
    for u0, u1, z0, z1 in ((0.0, x1 - x0, 0.0, .25), (0.0, x1 - x0, h - .45, h), (0.0, .40, .25, h - .45), (x1 - x0 - .40, x1 - x0, .25, h - .45)):
        south.quad(clay, 'panel', u0, u1, 0.0, ROOF + z0, ROOF + z1)
    n = -.10
    south.quad(clay, 'glass', o['u'][0], o['u'][1], n, ROOF + o['z'][0], ROOF + o['z'][1])
    for side in (o['u'][0], o['u'][1]):
        south.side(clay, 'panel', side, n, 0.0, ROOF + o['z'][0], ROOF + o['z'][1], 1 if side == o['u'][0] else -1)
    south.flat(clay, 'panel', o['u'][0], o['u'][1], n, 0.0, ROOF + o['z'][1], -1)
    south.flat(clay, 'panel', o['u'][0], o['u'][1], n, 0.0, ROOF + o['z'][0], 1)
    count = round((o['u'][1] - o['u'][0]) / 1.6)
    for k in range(count + 1):
        u = o['u'][0] + (o['u'][1] - o['u'][0]) * k / count
        south.box(clay, 'steel', max(u - .04, o['u'][0]), min(u + .04, o['u'][1]), n, n + .06, ROOF + o['z'][0], ROOF + o['z'][1])
    south.box(clay, 'steel', o['u'][0], o['u'][1], n, n + .06, ROOF + 2.30, ROOF + 2.36)
    for face, length in ((Face((x1, y0), (0.0, 1.0)), y1 - y0), (Face((x1, y1), (-1.0, 0.0)), x1 - x0), (Face((x0, y1), (0.0, -1.0)), y1 - y0)):
        face.quad(clay, 'panel', 0.0, length, 0.0, ROOF, top)
        k = 1.2
        while k < length - .5:                                          # panel joints
            face.box(clay, 'panel_dark', k - .01, k + .01, 0.0, .01, ROOF + .05, top - .05)
            k += 1.2
    clay.box('panel', x0 - .15, x1 + .15, y0 - .15, y1 + .15, top, top + .15)


def pergola(clay):
    """Heavy timber posts along the deck's front with knee braces, a beam on them and a
    ledger on the addition, rafters 0.6 m apart across both, a timber deck and a solid
    timber guard along the deck's front and ends."""
    x0, x1, y0, y1, h = PERGOLA
    deck = ROOF + .20
    clay.box('deck', x0, x1, y0, y1, ROOF, deck)
    for gx0, gx1, gy0, gy1 in ((x0, x1, y0, y0 + .10), (x0, x0 + .10, y0 + .10, y1), (x1 - .10, x1, y0 + .10, y1)):
        clay.box('timber', gx0, gx1, gy0, gy1, deck, deck + 1.10)
    posts = 7
    top = deck + h
    for k in range(posts):
        x = x0 + .30 + (x1 - x0 - .60) * k / (posts - 1)
        clay.box('timber', x - .13, x + .13, y0 + .20, y0 + .46, deck, top)
        for s in (-1, 1):
            if x0 + .5 < x + s * .9 < x1 - .5:
                along_box(clay, 'timber', (x + s * .13, y0 + .33, top - .95), (x + s * .95, y0 + .33, top - .13), .14, .07, .07)
    clay.box('timber', x0, x1, y0 + .18, y0 + .48, top, top + .40)                     # beam on the posts
    clay.box('timber', x0, x1, y1 - .30, y1, top, top + .40)                           # ledger on the addition
    x = x0 + .10
    while x < x1:
        clay.box('timber', x - .04, x + .04, y0 - .20, y1, top + .40, top + .65)
        x += .60


# ---- site and rooms --------------------------------------------------------------
def site(clay):
    clay.box('paving', 0.0, WIDTH + APRON, -APRON, 0.0, 0.0, .02)
    clay.box('paving', WIDTH, WIDTH + APRON, 0.0, DEPTH, 0.0, .02)


def rooms(clay):
    """Three open loft floors with their ceilings and a timber frame of posts and beams,
    seen through the big windows."""
    i0, i1, j0, j1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
    for fl, ceiling in ((GROUND + .01, FL2 - .40), (FL2, FL3 - .40), (FL3, ROOF - .40)):
        clay.quad('floor', (i0, j0, fl), (i1, j0, fl), (i1, j1, fl), (i0, j1, fl), facing=(0, 0, 1))
        clay.quad('interior', (i0, j0, ceiling), (i0, j1, ceiling), (i1, j1, ceiling), (i1, j0, ceiling), facing=(0, 0, -1))
        for y in (8.50, 16.50, 24.50):                    # on the side-street pier lines, clear of every window
            clay.box('beam', i0 - .02, i1 + .02, y - .15, y + .15, ceiling - .45, ceiling)
            for x in FRONT_PIERS[1:-1]:
                clay.box('beam', x - .18, x + .18, y - .18, y + .18, fl, ceiling - .45)
    clay.box('interior', 6.50, 6.65, j0 - .02, 7.0, GROUND, FL2 - .40)       # a lobby wall behind the second bay's doors
    clay.box('interior', 11.40, 11.55, j0 - .02, 7.0, GROUND, FL2 - .40)


def build():
    clay = Clay()
    walls(clay)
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


CAMERAS = ('front', 'front_corner', 'aerial', 'top', 'left_side', 'right_side', 'rear', 'rear_side', 'facade_close', 'arch_close',
           'window_close', 'entrance_contact', 'corner_close', 'pergola_close', 'roof_contact', 'match_front', 'match_oblique', 'match_top')


def entrances():
    doors = []
    for o in OPENINGS['front']:
        if o['kind'] == 'door':
            doors.append({'kind': 'street doors', 'facade': 'street', 'centre_xy_m': [round(sum(o['u']) / 2, 3), 0.0], 'route_direction': [0, -1],
                          'clear_width_m': 2.30, 'door_height_m': 2.40, 'threshold_top_m': GROUND, 'rise_m': GROUND,
                          'note': 'a pair of glazed steel doors under a segmental arch; one 0.15 m step up from the paving'})
    for o in OPENINGS['east']:
        if o['kind'] == 'door':
            doors.append({'kind': 'side doors', 'facade': 'east (side street)', 'centre_xy_m': [WIDTH, round(sum(o['u']) / 2, 3)], 'route_direction': [1, 0],
                          'clear_width_m': 1.50, 'door_height_m': 2.40, 'threshold_top_m': GROUND, 'rise_m': GROUND, 'note': 'a pair of glazed steel doors'})
    for o in OPENINGS['back']:
        if o['kind'] == 'loading':
            doors.append({'kind': 'loading door', 'facade': 'back', 'centre_xy_m': [round(WIDTH - sum(o['u']) / 2, 3), DEPTH], 'route_direction': [0, 1],
                          'clear_width_m': 3.60, 'door_height_m': 4.00, 'threshold_top_m': GROUND, 'rise_m': GROUND, 'note': 'inferred roll-up door'})
    return doors


def prework(candidate):
    return {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'variant_index': INDEX, 'state': 'prework', 'keeper_claimed': False,
        'runtime_seed_allowed': False, 'sources': source_lock(),
        'gate_a': {'front_oblique_top_coherent': True,
                   'note': 'The street view, oblique and roof view show one building: the same six-bay brick front, arched ground floor, corner, rooftop addition, pergola and mechanical enclosure.'},
        'measurement_contract': {
            'dimensions_m': {'width': WIDTH, 'depth': DEPTH, 'floors': [GROUND, FL2, FL3], 'roof': ROOF, 'parapet_top': WALL_TOP, 'coping': COPING,
                             'front_piers': list(FRONT_PIERS), 'side_piers': list(EAST_PIERS), 'addition': list(ADDITION), 'pergola': list(PERGOLA), 'mechanical': list(MECH)},
            'storeys': 3, 'storey_policy': 'fixed_authored_assembly',
            'scale_basis': ('No image carries a scale. The catalogue gives 36 by 28 m and 4.5 m storeys. A pinhole camera fitted to five corners in the oblique '
                            'with the frontage held at 36 m gives a depth of 28.7 m and a parapet top of 14.75 m (RMS 10.3 px); the street-view camera was '
                            'then fitted to the six front pilasters (RMS 7.9 px) and the window sills, heads and arches read from it.'),
            'source_measurements': {
                'front': ['Street view from across the street, south-east of the corner.',
                          'Six bays between brick pilasters; on the ground floor segmental arches with rowlock rings, glazed steel doors under two of them and steel windows under the rest.',
                          'Upper floors: one large steel window of small lites per bay, with a heavy central mullion, a brick lintel and a stone sill.',
                          'A corbelled brick frieze under a stone coping; the timber pergola shows above the parapet.',
                          'Side street: seven narrower bays with one window per floor, flat heads on the ground floor.'],
                'oblique': ['High view from the south-east.',
                            'The roof carries a light grey addition toward the back, a timber pergola over a deck in front of it with a solid timber guard, and a grey mechanical enclosure at its east end.',
                            'A lower brick building stands against the west wall.'],
                'top': ['Steep view from above, street at the bottom. The addition spans most of the width toward the back; the pergola runs in front of it; the enclosure stands east of both with two condensing units north of it.']},
            'source_conflicts': ['Depth. The oblique fit gives 28.7 m against the catalogue 28 m; built 28.5 m.',
                                 'The side-street bays are read from the oblique, where seven columns show; the street view is too foreshortened to count them.'],
            'hidden_assumptions': ['The west face is a blank party wall; a lower building stands against it in the oblique.',
                                   'The back face is inferred: one window per bay on every floor and a roll-up loading door.',
                                   'Interiors are three open loft floors with a timber frame of posts and beams, as the street view shows through the windows.',
                                   'People, the bicycle, trees, trucks, the rail yard and the neighbours belong to the site; only the paving is modelled.']},
        'roof_contract': {'form': 'flat membrane roof behind a parapet with a corbelled frieze and stone coping; a rooftop addition, a timber pergola over a deck, a mechanical enclosure',
                          'weathering': 'one closed roof; the coping covers the parapet'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed joints everywhere and head joints on the ground floor of the street faces are thin geometry strips; steel lites are muntin bars over one glass plane'},
        'identity_contract': ['three-storey red-brick factory on a corner, six bays by seven between brick pilasters', 'segmental-arched ground-floor openings with rowlock rings and glazed steel doors',
                              'large steel windows of small lites with central mullions, brick lintels and stone sills', 'corbelled brick frieze under a stone coping',
                              'rooftop addition with a heavy-timber pergola over a deck in front of it', 'grey mechanical enclosure on the roof'],
        'programme_contract': {'storeys': 3, 'use': 'converted loft: live-work and creative offices'},
        'contact_contract': {'base_datum_m': 0.0, 'lowest_geometry_m': 0.0, 'threshold_rise_m': GROUND,
                             'ground': 'paving 20 mm high, 2 m deep, along the street and the side street; nothing below grade'},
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
