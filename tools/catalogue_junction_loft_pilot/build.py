"""Build the Junction Converted Industrial Loft, Classic Red-Brick Factory Conversion, as an
RLASM 6.1 architectural-clay GLB.

Exact variant: `junction_converted_industrial_loft` / `classic_red_brick_factory` (variant 0).
The three locked images show a three-storey red-brick factory on a corner: six bays along the
street and seven along the side street between brick pilasters, segmental-arched openings on
the ground floor with glazed steel doors in two of them, large steel multi-pane windows above
with brick lintels and stone sills, piers rising through a corbelled frieze to a stone coping, and on the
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
TOP_CEILING = ROOF - .60         # the top floor's ceiling under a 0.6 m roof build-up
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
ADDITION = (1.20, 28.00, 16.50, 25.90, 3.60)   # rooftop addition: x from, x to, y from, y to, height
PERGOLA = (.75, 28.60, 9.70, 16.50, 2.95)      # x from, x to, y from (front), y to (the addition), post height
POSTS, RAFTER_PITCH = 5, 1.20                  # pergola posts along the deck front; rafter centres
DOOR_H, KICK = 2.40, .55                       # door leaf height; top of the solid kick panel, both above the threshold
MECH = (29.20, 31.90, 10.00, 20.00, 3.40)
APRON = 2.00
COURSE = .076
BRICK = .20

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b3aea4', 'module': 'site paving'},
    'stone': {'colour': '#cfc6b6', 'module': 'plinth, sills and coping'},
    'brick': {'colour': '#8e4431', 'module': 'red brick'},
    'brick_dark': {'colour': '#6e3326', 'module': 'arches and lintels'},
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


def fanlight(clay, face, o, n0, n1):
    """Under an arch: steel bars following the arch and glass filling it above the springing.
    Returns the height at which a vertical bar meets the head at u."""
    (_, _), (_, d) = o['u'], o['z']
    if 'arch' not in o:
        return lambda u: d - .03
    pts, (cu, cz, radius, _) = arc(o)
    for (ua, za), (ub, zb) in pairwise(pts):
        along_box(clay, 'steel', face.p(ua, (n0 + n1) / 2, za - .03), face.p(ub, (n0 + n1) / 2, zb - .03), .06, .03, .03)
    face.poly(clay, 'glass', [(u, z - .03) for u, z in pts], (n0 + n1) / 2)
    return lambda u: cz + math.sqrt(max(radius * radius - (u - cu) ** 2, 0.0)) - .06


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
    head = fanlight(clay, face, o, n0, n1) if 'arch' in o else (lambda u: top - w / 2)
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


def door_pair(o):
    """The width of the pair of leaves in a door opening: 2.4 m under the street arches, with
    fixed lights either side; the full opening inside its frame on the side street."""
    return 2.40 if 'arch' in o else o['u'][1] - o['u'][0] - .12


def door_bay(clay, face, o):
    """A door opening built as a door, not as a window with a frame over it. A pair of steel
    leaves stands in the middle, each with its own stiles, top rail, solid kick panel, glass
    and glazing bars; where the opening is wider, fixed lights either side stand on the same
    kick panels and carry their bars at the leaves' heights. A transom bar runs over the
    leaves, with a transom light above (and under an arch the fanlight). The window grid and
    its glass never cross a leaf. A stone threshold runs through the reveal."""
    (a, b), (c, d) = o['u'], o['z']
    n0, n1 = -.20, -.14
    mid = (n0 + n1) / 2
    w, stile = .06, .07
    top = o['arch'][0] if 'arch' in o else d
    cu = (a + b) / 2
    pair = door_pair(o)
    l0, l1 = cu - pair / 2, cu + pair / 2
    head = c + DOOR_H
    glass_top = head - stile
    rails = [c + KICK + (glass_top - c - KICK) * k / 4 for k in range(1, 4)]
    face.box(clay, 'steel', a + .0005, a + w, n0, n1, c + .0005, top)                       # frame jambs
    face.box(clay, 'steel', b - w, b - .0005, n0, n1, c + .0005, top)
    face.box(clay, 'steel', a + w, b - w, n0, n1, top - w / 2, top + w / 2)                 # head, or the bar at the springing
    face.box(clay, 'steel', a + w, b - w, n0 - .01, n1 + .01, head, head + .10)             # transom bar over the leaves

    def panel(u0, u1, glass_to):
        """A kick panel, its rail, glass to `glass_to` and the shared glazing bars."""
        face.box(clay, 'steel', u0, u1, -.19, -.15, c, c + KICK - .06)
        face.box(clay, 'steel', u0, u1, n0, n1, c + KICK - .06, c + KICK)
        face.quad(clay, 'glass', u0, u1, mid, c + KICK, glass_to)
        for z in rails:
            face.box(clay, 'steel', u0, u1, n0 + .005, n1 - .005, z - MUNTIN / 2, z + MUNTIN / 2)

    verticals = []
    if l0 > a + w + .2:                                                                   # fixed lights either side
        for u0, u1 in ((a + w, l0 - w), (l1 + w, b - w)):
            panel(u0, u1, head)
        face.box(clay, 'steel', l0 - w, l0, n0 - .01, n1 + .01, c + .0005, head)             # door frame between light and leaf
        face.box(clay, 'steel', l1, l1 + w, n0 - .01, n1 + .01, c + .0005, head)
        verticals += [(l0 - w / 2, w / 2), (l1 + w / 2, w / 2)]
    for p, q in ((l0, cu), (cu, l1)):                                                     # the two leaves
        face.box(clay, 'steel', p, p + stile, n0, n1, c, head)
        face.box(clay, 'steel', q - stile, q, n0, n1, c, head)
        face.box(clay, 'steel', p + stile, q - stile, n0, n1, glass_top, head)
        panel(p + stile, q - stile, glass_top)
        m = (p + q) / 2
        face.box(clay, 'steel', m - MUNTIN / 2, m + MUNTIN / 2, n0 + .005, n1 - .005, c + KICK, glass_top)
        verticals.append((m, MUNTIN / 2))
    verticals.append((cu, .05))
    for s in (-1, 1):                                                                     # pull handles on the meeting stiles
        face.box(clay, 'steel', cu + s * .05, cu + s * .02, n1, n1 + .04, c + 1.00, c + 1.35)
    upper = head + .10                                                                    # the transom light, and the fanlight
    bar_top = fanlight(clay, face, o, n0, n1) if 'arch' in o else (lambda u: top - w / 2)
    face.quad(clay, 'glass', a + w, b - w, mid, upper, top - w / 2)
    for u, half in verticals:
        face.box(clay, 'steel', u - half, u + half, n0 + .005, n1 - .005, upper, bar_top(u))
    rows = max(1, round((top - w / 2 - upper) / LITE_H))
    for k in range(1, rows):
        z = upper + (top - w / 2 - upper) * k / rows
        face.box(clay, 'steel', a + w, b - w, n0 + .005, n1 - .005, z - MUNTIN / 2, z + MUNTIN / 2)
    face.box(clay, 'stone', a - .02, b + .02, -WALL - .02, .05, c - .02, c + .005)              # threshold


def loading_door(clay, face, o):
    """A steel roll-up door on the loading bay, its slats lines 0.2 m apart."""
    (a, b), (c, d) = o['u'], o['z']
    n = -.30
    face.quad(clay, 'steel', a, b, n, c, d)
    z = c + .20
    while z < d - .05:
        face.box(clay, 'panel_dark', a + .02, b - .02, n, n + .01, z - .01, z + .01)
        z += .20
    face.box(clay, 'stone', a - .02, b + .02, -WALL - .02, .05, c - .02, c + .005)


# ---- walls -----------------------------------------------------------------------
def wall_material(u, z):
    if z < PLINTH:
        return 'stone', .03
    return 'brick', 0.0


def walls(clay):
    cuts = (PLINTH, FL2, FL3, ROOF)
    front, east, back = OPENINGS['front'], OPENINGS['east'], OPENINGS['back']
    skin(clay, FRONT, 0.0, WIDTH, 0.0, WALL_TOP, front, wall_material, cuts=((), cuts), inner=(GROUND, TOP_CEILING), inner_u=(WALL, WIDTH - WALL), heads_below=FL2)
    skin(clay, EAST, 0.0, DEPTH, 0.0, WALL_TOP, east, wall_material, cuts=((), cuts), inner=(GROUND, TOP_CEILING), inner_u=(WALL, DEPTH - WALL), heads_below=FL2)
    skin(clay, BACK, 0.0, WIDTH, 0.0, WALL_TOP, back, wall_material, cuts=((), cuts), inner=(GROUND, TOP_CEILING), inner_u=(WALL, WIDTH - WALL))
    skin(clay, WEST, 0.0, DEPTH, 0.0, WALL_TOP, [], wall_material, cuts=((), cuts), inner=(GROUND, TOP_CEILING), inner_u=(WALL, DEPTH - WALL))
    for face, items in ((FRONT, front), (EAST, east), (BACK, back)):
        for o in items:
            if o['kind'] == 'loading':
                loading_door(clay, face, o)
                continue
            if o['kind'] == 'door':
                door_bay(clay, face, o)
            else:
                steel(clay, face, o)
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
    """Brick pilasters at every pier, from the plinth up through the frieze to the coping;
    the corner piers wrap the corner. Each carries the wall's bed joints and stands on a
    stone base that returns round it 30 mm proud, like the base course on the walls. The
    back pilasters are inferred and stop under the corbel table."""
    w, out = PILASTER
    z0, z1, s = PLINTH, WALL_TOP, .03

    def pier(x0, x1, y0, y1, skip, top=z1):
        brick_block(clay, x0, x1, y0, y1, z0, top, skip=skip)
        clay.box('stone', x0 - (0 if 'w' in skip else s), x1 + (0 if 'e' in skip else s),
                 y0 - (0 if 's' in skip else s), y1 + (0 if 'n' in skip else s), 0.0, z0)
    for x in FRONT_PIERS[1:-1]:
        pier(x - w / 2, x + w / 2, -out, 0.0, 'n')
    pier(0.0, w, -out, 0.0, 'n')                                    # west end of the front
    pier(WIDTH - w, WIDTH + out, -out, 0.0, 'n')                    # south-east corner: an L outside the walls,
    pier(WIDTH, WIDTH + out, 0.0, w, 'ws')                          # the street leg and the side-street leg
    for y in EAST_PIERS[1:-1]:
        pier(WIDTH, WIDTH + out, y - w / 2, y + w / 2, 'w')
    pier(WIDTH, WIDTH + out, DEPTH - w, DEPTH, 'w')                 # north end of the side
    for x in FRONT_PIERS[1:-1]:
        pier(x - w / 2, x + w / 2, DEPTH, DEPTH + out * .6, 's', top=CORBEL[0][0])
    clay.box('stone', -s, 0.0, DEPTH, DEPTH + s, 0.0, z0)            # close the north-west corner of the base course


def bays(piers, w, first, last):
    """The stretches of wall between pier faces: `first` and `last` are the inner faces of
    the end piers."""
    edges = [first] + [v for p in piers[1:-1] for v in (p - w / 2, p + w / 2)] + [last]
    return list(zip(edges[::2], edges[1::2]))


def corbels(clay):
    """The corbelled frieze in pier-and-panel: three courses of the wall brick stepping out
    between the piers on the street and the side street, the piers rising past them to the
    coping; a continuous table on the inferred back. The stone coping overhangs the piers
    and the outermost course."""
    w, out = PILASTER
    for z0, z1, step in CORBEL:
        for x0, x1 in bays(FRONT_PIERS, w, w, WIDTH - w):
            brick_block(clay, x0, x1, -step, 0.0, z0, z1, skip='nwe')
        for y0, y1 in bays(EAST_PIERS, w, w, DEPTH - w):
            brick_block(clay, WIDTH, WIDTH + step, y0, y1, z0, z1, skip='wsn')
        brick_block(clay, 0.0, WIDTH, DEPTH, DEPTH + step, z0, z1, skip='s')
    c, o = .05, out + .05
    clay.box('stone', -c, WIDTH + o, -o, WALL + c, WALL_TOP, COPING)
    clay.box('stone', WIDTH - WALL - c, WIDTH + o, WALL + c, DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WALL + c, WALL + c, DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WIDTH + o, DEPTH - WALL - c, DEPTH + o, WALL_TOP, COPING)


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
    south = Face((x0, y0), (1.0, 0.0))                                  # a framed louvre on the south face
    lo, hi = ROOF + 1.00, ROOF + 2.60
    for u0, u1, z0, z1 in ((.50, .56, lo, hi), (x1 - x0 - .56, x1 - x0 - .50, lo, hi), (.56, x1 - x0 - .56, lo, lo + .06), (.56, x1 - x0 - .56, hi - .06, hi)):
        south.box(clay, 'steel', u0, u1, 0.0, .04, z0, z1)
    z = lo + .14
    while z < hi - .1:
        south.box(clay, 'steel', .56, x1 - x0 - .56, 0.0, .025, z, z + .03)
        z += .12
    for face, length in ((Face((x1, y0), (0.0, 1.0)), y1 - y0), (Face((x1, y1), (-1.0, 0.0)), x1 - x0)):
        k = 1.25
        while k < length - .4:                                          # panel joints
            face.box(clay, 'steel', k - .01, k + .01, 0.0, .01, ROOF + .05, ROOF + h - .05)
            k += 1.25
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
    clay.quad('floor', (x0, y0, ROOF + .15), (x1, y0, ROOF + .15), (x1, y1, ROOF + .15), (x0, y1, ROOF + .15), facing=(0, 0, 1))   # a raised floor inside


def pergola(clay):
    """Five heavy timber posts along the deck's front with knee braces and a beam on them, a
    ledger on the addition's south wall below its roof slab, rafters 0.10 by 0.30 m about
    1.2 m apart from the beam to the ledger (stopping short of the slab edge), a timber deck
    and a solid timber guard along the deck's front and ends."""
    x0, x1, y0, y1, h = PERGOLA
    deck = ROOF + .20
    clay.box('deck', x0, x1, y0, y1, ROOF, deck)
    for gx0, gx1, gy0, gy1 in ((x0, x1, y0, y0 + .10), (x0, x0 + .10, y0 + .10, y1), (x1 - .10, x1, y0 + .10, y1)):
        clay.box('timber', gx0, gx1, gy0, gy1, deck, deck + 1.10)
    top = deck + h
    for k in range(POSTS):
        x = x0 + .30 + (x1 - x0 - .60) * k / (POSTS - 1)
        clay.box('timber', x - .15, x + .15, y0 + .18, y0 + .48, deck, top)
        for s in (-1, 1):
            if x0 + .5 < x + s * 1.1 < x1 - .5:
                along_box(clay, 'timber', (x + s * .15, y0 + .33, top - 1.06), (x + s * 1.15, y0 + .33, top - .06), .16, .08, .08)
    clay.box('timber', x0, x1, y0 + .16, y0 + .50, top, top + .40)                     # beam on the posts
    clay.box('timber', x0, x1, y1 - .30, y1, top, top + .40)                           # ledger on the addition's wall
    count = round((x1 - x0 - .20) / RAFTER_PITCH)
    for k in range(count + 1):
        x = x0 + .10 + (x1 - x0 - .20) * k / count
        clay.box('timber', x - .05, x + .05, y0 - .30, y1 - .16, top + .40, top + .70)


# ---- site and rooms --------------------------------------------------------------
def site(clay):
    """Paving 20 mm high along the street and the side street: its top and its outer edges.
    It has no underside and no face against the building, so nothing of it lies in a plane
    with the pier bases or the walls."""
    t, x1 = .02, WIDTH + APRON
    clay.quad('paving', (0.0, -APRON, t), (x1, -APRON, t), (x1, 0.0, t), (0.0, 0.0, t), facing=(0, 0, 1))
    clay.quad('paving', (WIDTH, 0.0, t), (x1, 0.0, t), (x1, DEPTH, t), (WIDTH, DEPTH, t), facing=(0, 0, 1))
    for a, b, f in (((0.0, -APRON), (x1, -APRON), (0, -1, 0)), ((x1, -APRON), (x1, DEPTH), (1, 0, 0)),
                    ((x1, DEPTH), (WIDTH, DEPTH), (0, 1, 0)), ((0.0, 0.0), (0.0, -APRON), (-1, 0, 0))):
        clay.quad('paving', (*a, 0.0), (*b, 0.0), (*b, t), (*a, t), facing=f)


def rooms(clay):
    """Three open loft floors with their ceilings and a timber frame of posts and beams,
    seen through the big windows."""
    i0, i1, j0, j1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
    for fl, ceiling in ((GROUND + .01, FL2 - .40), (FL2, FL3 - .40), (FL3, TOP_CEILING)):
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
                          'clear_width_m': round(door_pair(o) - .14, 2), 'door_height_m': DOOR_H, 'threshold_top_m': GROUND, 'rise_m': GROUND,
                          'note': 'a pair of glazed steel doors with kick panels between fixed lights, under a transom and a segmental-arched fanlight; one 0.15 m step up from the paving'})
    for o in OPENINGS['east']:
        if o['kind'] == 'door':
            doors.append({'kind': 'side doors', 'facade': 'east (side street)', 'centre_xy_m': [WIDTH, round(sum(o['u']) / 2, 3)], 'route_direction': [1, 0],
                          'clear_width_m': round(door_pair(o) - .14, 2), 'door_height_m': DOOR_H, 'threshold_top_m': GROUND, 'rise_m': GROUND, 'note': 'a pair of glazed steel doors with kick panels under a transom light'})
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
                          'The piers rise to the coping; between them corbel tables step out under a plain parapet band; the timber pergola shows above the parapet.',
                          'The entrances are pairs of glazed steel leaves with solid kick panels, their lights lining up with the fixed lights beside them.',
                          'Side street: seven narrower bays with one window per floor, flat heads on the ground floor.'],
                'oblique': ['High view from the south-east.',
                            'The roof carries a light grey addition toward the back, a timber pergola over a deck in front of it with a solid timber guard, and a grey mechanical enclosure at its east end.',
                            'A lower brick building stands against the west wall.'],
                'top': ['Steep view from above, street at the bottom. The addition spans most of the width toward the back, about 0.7 m from the west parapet; the pergola runs in front of it nearly to the west parapet, on five posts with about twenty rafters; the enclosure stands east of both with two condensing units north of it.']},
            'source_conflicts': ['Depth. The oblique fit gives 28.7 m against the catalogue 28 m; built 28.5 m.',
                                 'Side-street bays. Built seven, read from columns in the oblique; an independent count of the oblique found six wider windows, and the street view is too foreshortened to settle it. Left open.',
                                 'Rooftop position. v003 stood the addition and pergola about 2 m too far east against the roof view; v004 moves their west ends to 1.2 m and 0.75 m and keeps the east ends.'],
            'hidden_assumptions': ['The west face is a blank party wall; a lower building stands against it in the oblique.',
                                   'The back face is inferred: one window per bay on every floor and a roll-up loading door.',
                                   'Interiors are three open loft floors with a timber frame of posts and beams, as the street view shows through the windows.',
                                   'People, the bicycle, trees, trucks, the rail yard and the neighbours belong to the site; only the paving is modelled.']},
        'roof_contract': {'form': 'flat membrane roof on a 0.6 m build-up over the top-floor ceiling, behind a parapet with piers, corbel tables and a stone coping; a rooftop addition, a timber pergola over a deck, a mechanical enclosure',
                          'weathering': 'one closed roof; the coping covers the parapet'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed joints everywhere and head joints on the ground floor of the street faces are thin geometry strips; window lites are muntin bars over one glass plane; each door leaf has its own glass between its stiles'},
        'identity_contract': ['three-storey red-brick factory on a corner, six bays by seven between brick pilasters', 'segmental-arched ground-floor openings with rowlock rings and glazed steel doors',
                              'large steel windows of small lites with central mullions, brick lintels and stone sills', 'piers rising through a corbelled brick frieze to a stone coping',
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
