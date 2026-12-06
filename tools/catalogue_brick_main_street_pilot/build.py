"""Build the Historical Brick Main Street, Victorian Polychrome, as an RLASM 6.1
architectural-clay GLB.

Exact variant: `historical_brick_main_street` / `historical_brick_victorian` (variant 0).
The three locked images show a two-storey Victorian commercial block on a corner with a lane:
red brick banded in cream, a forest-green cast-iron shopfront of two shops between four
pilasters with recessed entries under arches of iron lacework, six round-arched windows
upstairs (a pair, two singles and a pair) with cream archivolts and keystones and twisted
colonnettes between each pair, an ornamental frieze and a bracketed cornice under a brick
parapet with pedestals and finials, a banded side wall to the lane with arched windows and a
chimney, and behind the parapet an L-shaped hipped roof of corrugated iron round a gravel
deck. The model is plain constructive geometry written with the shared `clay_kit`.

    python3 tools/catalogue_brick_main_street_pilot/build.py --output <new directory> --version <n>

The output directory must not exist: RLASM never overwrites a candidate. The GLB, its
renders and boards are review material and stay outside Git until a person activates them.

Frame: x east along the street front, y north from the street toward the back, z up,
metres. The lane runs along the west side (x = 0); the east wall is a party wall. Grade is
z = 0; the face of the upper brick is y = 0.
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

SLUG = 'brick-main-street-victorian'
ARCHETYPE, VARIANT, INDEX = 'historical_brick_main_street', 'historical_brick_victorian', 0
TITLE = 'Victorian Polychrome'
SOURCE_DIR = 'frontend/public/archetypes/buildings/historical_brick_main_street'
SOURCES = {'front': f'variant_{INDEX}.png', 'oblique': f'variant_{INDEX}_angle_60.jpg', 'top': f'variant_{INDEX}_angle_90.jpg'}

# ---- measured contract (metres) ------------------------------------------------
WIDTH, DEPTH = 15.00, 18.00
WALL = .35                        # brick, a brick and a half
GROUND = .15                      # shop floors and the recessed entries
PLINTH = .30                      # bluestone base course on the brick walls
SHOP_HEAD = 3.50                  # top of the shopfront frames and pilasters
FASCIA = 4.25                     # top of the fascia; the shop cornice above it
SHOP_TOP = 4.65                   # top of the shop cornice
STRING = 4.85                     # top of the cream string course; the upper floor
CEIL1, CEIL2 = 4.35, 8.30         # ceilings of the shops and the upper floor
FRIEZE = (8.00, 8.55)             # ornamental cream frieze
CORNICE = ((8.55, 8.68, .12), (8.68, 8.82, .24), (8.82, 8.95, .36))   # cream steps: bottom, top, how far proud
EAVE = 9.00                       # eaves of the roof behind the parapet, and the deck
WALL_TOP = 9.65                   # brick top of the parapets; the coping above
COPING = 9.80
PEDESTAL, CAP, FINIAL = 10.05, 10.20, .28     # pedestal top, cap top, half-round finial radius
PIERS = ((0.00, .75), (7.10, 7.90), (14.25, 15.00))
PIER_OUT = .12
BANDS = ((.74, .97), (1.53, 1.76), (2.32, 2.55), (3.11, 3.34), (4.36, 4.59), (5.10, 5.33), (5.76, 5.99),   # cream brick bands, three
         (6.55, 6.72), (6.84, 7.07), (7.50, 7.73), (8.20, 8.43), (8.90, 9.13))                     # courses deep, from the starts measured on the lane wall and front
UPPER = ((1.40, 2.40), (2.85, 3.85), (5.25, 6.25), (8.75, 9.75), (11.15, 12.15), (12.60, 13.60))
UP_SILL, UP_SPRING = 5.30, 6.85   # round heads: radius half the 1.0 m width, crowns at 7.35
COLONNETTES = (2.625, 12.375)     # twisted colonnettes between each pair
WEST_GROUND = (9.70, 13.00, 16.40)   # centres along y of the arched lane windows: the street view shows
                                      # plain wall to about 9.8 m, the oblique a first window near 9 m
WEST_UPPER = (9.70, 13.00)
BACK_DOORS = ((1.20, 2.20), (12.80, 13.80))    # x from, x to: one for each shop (inferred)
BACK_GROUND = ((4.50, 5.70), (9.30, 10.50))
BACK_UPPER = ((2.00, 3.00), (5.00, 6.00), (9.00, 10.00), (12.00, 13.00))
# shopfront
DISPLAYS = ((.75, 2.80), (5.15, 7.10), (11.90, 14.25))
LEFT_ENTRY = (2.80, 5.15, 1.50)  # x from, x to, depth of the recess
LOBBY = (7.90, 11.90, 1.20)
COLUMN = 9.825                    # cast-iron column between the lobby's two arches
ARCHES = ((2.80, 5.15), (7.90, 9.73), (9.92, 11.90))
SPRING, CROWN = 2.85, 3.40        # shopfront arches
BULK, TRANSOM, HEAD = .80, (2.85, 2.95), 3.45
PARTITION = (7.40, 7.60)
# roof: an L of hipped ranges round a deck. The street and lane slopes are steeper than the
# slopes falling to the deck, so the ridges stand nearer the street and the lane.
RANGE = 7.20                      # inner edge of the front range (y) and of the west range (x)
OUTER_RUN, OUTER_PITCH = 2.75, 28   # street and lane slopes: run from the parapet to the ridge, pitch
EAST_RUN, BACK_RUN = 2.00, 2.25   # the hipped ends
CHIMNEY = (-.02, .85, 6.65, 7.85, 10.85)       # x, x, y, y, top of the stack below its corbel
APRON = 2.50
COURSE = .076
BRICK = .23

PALETTE = {  # role -> flat colour (sRGB), in node order
    'paving': {'colour': '#b3aea4', 'module': 'site paving'},
    'plinth': {'colour': '#625e59', 'module': 'bluestone base course'},
    'brick': {'colour': '#a8644b', 'module': 'red brick'},
    'cream': {'colour': '#d0b78b', 'module': 'cream brick bands'},
    'mortar': {'colour': '#c2b4a1', 'module': 'mortar joints'},
    'brick_dark': {'colour': '#74402e', 'module': 'sunk parapet panels and the flue'},
    'stone': {'colour': '#d7c59e', 'module': 'carved cream dressings: archivolts, keystones, sills, frieze, cornice, coping'},
    'shopfront': {'colour': '#3f4d41', 'module': 'cast-iron and timber shopfront', 'roughness': .55},
    'iron': {'colour': '#2f3b33', 'module': 'arches, lacework and the column', 'roughness': .5},
    'frame': {'colour': '#323e35', 'module': 'window sashes and doors', 'roughness': .55},
    'mosaic': {'colour': '#a69d90', 'module': 'tiled entry floors'},
    'roofing': {'colour': '#7b7974', 'module': 'corrugated iron', 'roughness': .55},
    'rib': {'colour': '#908d88', 'module': 'corrugation ribs', 'roughness': .55},
    'metal': {'colour': '#9a9893', 'module': 'flashings, hatches and vents', 'roughness': .45},
    'deck': {'colour': '#7f7a71', 'module': 'gravel roof deck'},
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
        clay.polygon(role, [self.p(u, n, z) for u, z in pts], facing=(self.out[0] * sign, self.out[1] * sign, 0.0))

    def extrude(self, clay, role, pts, n0, n1):
        """A prism: the (u, z) outline between n0 and n1."""
        clay.loft(role, [[self.p(u, n, z) for u, z in pts] for n in (n0, n1)])


FRONT = Face((0.0, 0.0), (1.0, 0.0))            # u = x
EAST = Face((WIDTH, 0.0), (0.0, 1.0))           # u = y: the party wall
BACK = Face((WIDTH, DEPTH), (-1.0, 0.0))        # u = WIDTH - x
WEST = Face((0.0, DEPTH), (0.0, -1.0))          # u = DEPTH - y: the lane


def band(z):
    return any(a - 1e-9 <= z <= b + 1e-9 for a, b in BANDS)


def band_cuts(z0, z1):
    return [v for a, b in BANDS for v in (a, b) if z0 < v < z1]


# ---- openings -------------------------------------------------------------------
def opening(u0, u1, z0, z1, kind, **extra):
    return {'u': (r6(u0), r6(u1)), 'z': (r6(z0), r6(z1)), 'kind': kind, **extra}


def round_headed(u0, u1, sill, spring, kind='window', **extra):
    half = (u1 - u0) / 2
    return opening(u0, u1, sill, spring + half + .05, kind, arch=(spring, half), **extra)


def make_openings():
    front = [round_headed(a, b, UP_SILL, UP_SPRING, dressed=True) for a, b in UPPER]
    for a, b in ((PIERS[0][1], PIERS[1][0]), (PIERS[1][1], PIERS[2][0])):        # sunk panels in the parapet
        mid, count = (a + b) / 2, 7
        for k in range(count):
            c = mid + (k - (count - 1) / 2) * .90
            front.append(opening(c - .10, c + .10, 9.05, 9.35, 'panel', depth=.05))
    west = []
    for y in WEST_GROUND:
        west.append(round_headed(DEPTH - y - .475, DEPTH - y + .475, .70, 2.55, dressed=True))
    for y in WEST_UPPER:
        west.append(opening(DEPTH - y - .45, DEPTH - y + .45, 5.35, 7.30, 'window', lintel='stone'))
    back = []
    for x0, x1 in BACK_DOORS:
        back.append(opening(WIDTH - x1, WIDTH - x0, GROUND, 2.35, 'door', lintel='brick_dark'))
    for x0, x1 in BACK_GROUND:
        back.append(opening(WIDTH - x1, WIDTH - x0, .90, 2.60, 'window', lintel='brick_dark'))
    for x0, x1 in BACK_UPPER:
        back.append(opening(WIDTH - x1, WIDTH - x0, 5.35, 7.25, 'window', lintel='brick_dark'))
    return {'front': front, 'west': west, 'back': back, 'east': []}


OPENINGS = make_openings()


def inside(o, u, z):
    (a, b), (c, d) = o['u'], o['z']
    return a - 1e-9 <= u <= b + 1e-9 and c - 1e-9 <= z <= d + 1e-9


def skin(clay, face, u0, u1, z0, z1, openings, material, cuts=((), ()), inner=(), inner_u=None, heads_below=0.0):
    """One wall as a grid of faces. `material(u, z)` gives the outer face's role for each cell,
    or None where something else stands in front; every cell edge is shared with its
    neighbour, so no hairline shows. `inner` lists the z ranges that get a room face at the
    wall's back. Openings get reveals through the wall, an arched one up to its springing
    (arch() builds the rest); a sunk panel gets a shallow reveal and a dark back. Brick gets
    mortar bed joints, and head joints below `heads_below`."""
    iu0, iu1 = inner_u or (u0, u1)
    us = sorted({u0, u1, *(v for o in openings for v in o['u']), *(v for v in (*cuts[0], iu0, iu1) if u0 < v < u1)})
    zs = sorted({z0, z1, *(v for o in openings for v in o['z']), *(o['arch'][0] for o in openings if 'arch' in o),
                 *(v for v in (*cuts[1], *(w for r in inner for w in r)) if z0 < v < z1)})
    for ua, ub in pairwise(us):
        for za, zb in pairwise(zs):
            um, zm = (ua + ub) / 2, (za + zb) / 2
            if any(inside(o, um, zm) for o in openings):
                continue
            role = material(um, zm)
            if role is not None:
                face.quad(clay, role, ua, ub, 0.0, za, zb)
                if role in ('brick', 'cream'):
                    courses(clay, face, ua, ub, za, zb)
                    if zb <= heads_below + 1e-9:
                        head_joints(clay, face, ua, ub, za, zb)
            if any(r0 - 1e-9 <= za and zb <= r1 + 1e-9 for r0, r1 in inner) and iu0 - 1e-9 <= ua and ub <= iu1 + 1e-9:
                face.quad(clay, 'interior', ua, ub, -WALL, za, zb, sign=-1)
    for o in openings:
        reveal(clay, face, o, zs, material)
        if 'arch' in o:
            arch(clay, face, o)


def reveal(clay, face, o, zs, material):
    (a, b), (c, d) = o['u'], o['z']
    depth = o.get('depth', WALL)
    top = o['arch'][0] if 'arch' in o else d
    for za, zb in pairwise(zs):
        if c - 1e-9 <= za and zb <= top + 1e-9:
            for u, sign in ((a, 1), (b, -1)):
                role = material(u - sign * .01, (za + zb) / 2) or 'brick'
                face.side(clay, role if role in ('brick', 'cream') else 'brick', u, -depth, 0.0, za, zb, sign)
    if 'arch' not in o:
        face.flat(clay, 'brick', a, b, -depth, 0.0, d, -1)
    face.flat(clay, 'stone' if o['kind'] in ('window', 'door') else 'brick', a, b, -depth, 0.0, c, 1)
    if o['kind'] == 'panel':
        face.quad(clay, 'brick_dark', a, b, -depth, c, d)


def arc(o, steps=14):
    """The round head over an opening, as points from its west springing to its east."""
    (a, b), _ = o['u'], o['z']
    spring, rise = o['arch']
    half = (b - a) / 2
    radius = (half * half + rise * rise) / (2 * rise)
    cz = spring + rise - radius
    t0 = math.atan2(spring - cz, half)
    cu = (a + b) / 2
    return [(r6(cu + radius * math.cos(math.pi - t0 - (math.pi - 2 * t0) * k / steps)), r6(cz + radius * math.sin(math.pi - t0 - (math.pi - 2 * t0) * k / steps)))
            for k in range(steps + 1)], (cu, cz, radius, t0)


def arch(clay, face, o):
    """Brick fills the opening's head outside the arch, and the arch's soffit follows it
    through the wall."""
    (a, b), (_, d) = o['u'], o['z']
    pts, (cu, cz, _, _) = arc(o)
    face.poly(clay, 'brick', pts + [(b, d), (a, d)], 0.0)
    face.poly(clay, 'interior', (pts + [(b, d), (a, d)])[::-1], -WALL, sign=-1)
    for (ua, za), (ub, zb) in pairwise(pts):
        mu, mz = (ua + ub) / 2, (za + zb) / 2
        clay.quad('brick', face.p(ua, 0.0, za), face.p(ub, 0.0, zb), face.p(ub, -WALL, zb), face.p(ua, -WALL, za),
                  facing=(face.a[0] * (cu - mu), face.a[1] * (cu - mu), cz - mz))


def ring(clay, face, pts, centre, width, n0, n1, role):
    """A band round an arc, `width` wide, standing between n0 and n1: front, back edge faces."""
    cu, cz = centre
    outer = []
    for u, z in pts:
        t = math.atan2(z - cz, u - cu)
        r = math.hypot(u - cu, z - cz) + width
        outer.append((r6(cu + r * math.cos(t)), r6(cz + r * math.sin(t))))
    for k in range(len(pts) - 1):
        face.poly(clay, role, [pts[k], pts[k + 1], outer[k + 1], outer[k]], n1)
    for edge, sign in ((outer, 1), (pts, -1)):
        for (ua, za), (ub, zb) in pairwise(edge):
            mu, mz = (ua + ub) / 2, (za + zb) / 2
            clay.quad(role, face.p(ua, n0, za), face.p(ub, n0, zb), face.p(ub, n1, zb), face.p(ua, n1, za),
                      facing=(face.a[0] * (mu - cu) * sign, face.a[1] * (mu - cu) * sign, (mz - cz) * sign))
    for (u, z) in (pts[0], pts[-1]):                             # the ring's feet
        t = math.atan2(z - cz, u - cu)
        face.flat(clay, role, min(u, u + width * math.cos(t)), max(u, u + width * math.cos(t)), n0, n1, z, -1)
    return outer


def courses(clay, face, ua, ub, za, zb, n=.003):
    k = math.floor(za / COURSE)
    while True:
        z = round(k * COURSE, 6)
        if z >= zb - 1e-6:
            break
        lo, hi = max(z, za), min(z + .010, zb)
        if hi - lo > 1e-4 and z > 1e-9:
            face.quad(clay, 'mortar', ua, ub, n, lo, hi)
        k += 1


def head_joints(clay, face, ua, ub, za, zb, n=.003):
    """A head joint 10 mm wide every brick length, half a brick over on alternate courses."""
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
                    face.quad(clay, 'mortar', a, b, n, lo, hi)
                j += 1
        k += 1


# ---- solid brick pieces ------------------------------------------------------------
def banded_block(clay, x0, x1, y0, y1, z0, z1, skip=(), bands=True, flue=None):
    """A brick prism whose sides change to cream in the bands, with bed joints on its brick
    and cream; `skip` names sides that stand against a wall ('s', 'n', 'w', 'e'). With `flue`
    (x0, x1, y0, y1) the top is a frame round that opening."""
    if flue:
        fx0, fx1, fy0, fy1 = flue
        for a, b, c, d in ((x0, fx0, y0, y1), (fx1, x1, y0, y1), (fx0, fx1, y0, fy0), (fx0, fx1, fy1, y1)):
            clay.quad('brick', (a, c, z1), (b, c, z1), (b, d, z1), (a, d, z1), facing=(0, 0, 1))
    else:
        clay.quad('brick', (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), facing=(0, 0, 1))
    clay.quad('brick', (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), facing=(0, 0, -1))
    zs = sorted({z0, z1, *(band_cuts(z0, z1) if bands else ())})
    sides = {'s': Face((x0, y0), (1.0, 0.0)), 'e': Face((x1, y0), (0.0, 1.0)), 'n': Face((x1, y1), (-1.0, 0.0)), 'w': Face((x0, y1), (0.0, -1.0))}
    length = {'s': x1 - x0, 'n': x1 - x0, 'e': y1 - y0, 'w': y1 - y0}
    for key, face in sides.items():
        if key in skip:
            continue
        for za, zb in pairwise(zs):
            role = 'cream' if bands and band((za + zb) / 2) else 'brick'
            face.quad(clay, role, 0.0, length[key], 0.0, za, zb)
            courses(clay, face, 0.0, length[key], za, zb)


# ---- windows ---------------------------------------------------------------------
def sash(clay, face, o, inset=.10):
    """A painted timber sash window set back in its reveal: a frame, a meeting rail, and under
    a round head a transom at the springing with the fanlight's frame following the arch."""
    (a, b), (c, d) = o['u'], o['z']
    n0, n1 = -inset - .07, -inset
    top = o['arch'][0] if 'arch' in o else d
    w = .06
    face.box(clay, 'frame', a + .0005, a + w, n0, n1, c + .0005, top)
    face.box(clay, 'frame', b - w, b - .0005, n0, n1, c + .0005, top)
    face.box(clay, 'frame', a + w, b - w, n0, n1, c + .0005, c + w)
    face.box(clay, 'frame', a + w, b - w, n0, n1, top - w, top + (0.0 if 'arch' in o else -.0005))
    meet = c + (top - c) * .52
    face.box(clay, 'frame', a + w, b - w, n0 - .02, n1 - .01, meet - .025, meet + .025)
    face.quad(clay, 'glass', a + w, b - w, (n0 + n1) / 2, c + w, top - w)
    if 'arch' in o:
        pts, _ = arc(o)
        for (ua, za), (ub, zb) in pairwise(pts):
            along_box(clay, 'frame', face.p(ua, (n0 + n1) / 2, za), face.p(ub, (n0 + n1) / 2, zb), .07, .055, .0)
        face.poly(clay, 'glass', pts, (n0 + n1) / 2)
        face.box(clay, 'frame', (a + b) / 2 - .02, (a + b) / 2 + .02, n0 + .005, n1 - .005, top, max(z for _, z in pts) - .03)


def dressings(clay, face, o):
    """The cream surround of a dressed round-headed window: jamb architraves, impost blocks,
    an archivolt with a keystone, and a sill."""
    (a, b), (c, _) = o['u'], o['z']
    spring, _ = o['arch']
    for u0, u1 in ((a - .12, a), (b, b + .12)):
        face.box(clay, 'stone', u0, u1, 0.0, .03, c, spring)
        face.box(clay, 'stone', u0 - .04, u1 + .04, 0.0, .06, spring - .12, spring)
    pts, (cu, cz, _, _) = arc(o)
    ring(clay, face, pts, (cu, cz), .16, 0.0, .04, 'stone')
    crown = max(z for _, z in pts)
    face.extrude(clay, 'stone', [(cu - .09, crown - .05), (cu + .09, crown - .05), (cu + .13, crown + .30), (cu - .13, crown + .30)], 0.0, .07)
    face.box(clay, 'stone', a - .16, b + .16, -.03, .07, c - .12, c)


def flat_window_trim(clay, face, o):
    (a, b), (c, d) = o['u'], o['z']
    face.box(clay, 'stone', a - .08, b + .08, -.03, .06, c - .10, c)
    role = o.get('lintel', 'stone')
    face.box(clay, role, a - .10, b + .10, 0.0, .02 if role == 'brick_dark' else .04, d, d + .22)


def door(clay, face, o):
    """A painted timber back door, four sunk panels below a glazed top light."""
    (a, b), (c, d) = o['u'], o['z']
    n = -.12
    face.box(clay, 'frame', a, b, n - .05, n, c, d)
    face.quad(clay, 'glass', a + .10, b - .10, n + .001, d - .45, d - .10)
    mid = (a + b) / 2
    for u0, u1 in ((a + .10, mid - .05), (mid + .05, b - .10)):
        for z0, z1 in ((c + .15, c + .85), (c + .95, d - .55)):
            face.box(clay, 'frame', u0, u1, n, n + .012, z0, z0 + .03)
            face.box(clay, 'frame', u0, u1, n, n + .012, z1 - .03, z1)
    face.box(clay, 'stone', a - .02, b + .02, -WALL, .08, c - .03, c)
    face.box(clay, o.get('lintel', 'stone'), a - .10, b + .10, 0.0, .02, d, d + .22)


def colonnette(clay, x):
    """A twisted cream colonnette between a pair of windows, on a base, under a capital."""
    y = -.14
    clay.box('stone', x - .15, x + .15, y - .14, 0.0, UP_SILL, UP_SILL + .14)
    clay.box('stone', x - .20, x + .20, y - .16, 0.0, UP_SPRING - .14, UP_SPRING)
    rings, steps, lobes = [], 14, 8
    z0, z1 = UP_SILL + .14, UP_SPRING - .14
    for k in range(steps + 1):
        z = z0 + (z1 - z0) * k / steps
        twist = 2.0 * math.pi * 2.2 * k / steps
        rings.append([(r6(x + (.10 if j % 2 else .075) * math.cos(twist + math.pi * j / lobes)),
                       r6(y + (.10 if j % 2 else .075) * math.sin(twist + math.pi * j / lobes)), r6(z)) for j in range(2 * lobes)])
    clay.loft('stone', rings)


# ---- walls -----------------------------------------------------------------------
def in_pier(u):
    return any(a - 1e-9 <= u <= b + 1e-9 for a, b in PIERS)


def front_material(u, z):
    if z < STRING or FRIEZE[0] <= z < CORNICE[-1][1]:
        return None                                   # the string course, frieze and cornice stand there
    if in_pier(u) and z < FRIEZE[0]:
        return None                                   # the piers stand there
    if z >= CORNICE[-1][1]:
        return None if in_pier(u) else 'brick'        # the pedestals, and the plain parapet between them
    return 'cream' if band(z) else 'brick'


def west_material(u, z):
    y = DEPTH - u
    if y < WALL and z < SHOP_TOP:
        return None                                   # the corner pilaster, fascia and cornice
    if CHIMNEY[2] <= y <= CHIMNEY[3] and z > CORNICE[-1][1]:
        return None                                   # the chimney stands proud there
    if z < PLINTH:
        return 'plinth'
    return 'cream' if band(z) else 'brick'


def east_material(u, z):
    if u < WALL and z < SHOP_TOP:
        return None
    return 'plinth' if z < PLINTH else 'brick'


def back_material(u, z):
    return 'plinth' if z < PLINTH else 'brick'


def walls(clay):
    rooms_z = ((GROUND, CEIL1), (STRING, CEIL2))
    bands = band_cuts(0.0, WALL_TOP)
    pier_cuts = [v for a, b in PIERS for v in (a, b)]
    skin(clay, FRONT, 0.0, WIDTH, SHOP_TOP, WALL_TOP, OPENINGS['front'], front_material,
         cuts=(pier_cuts, (STRING, FRIEZE[0], CORNICE[-1][1], *bands)), inner=((STRING, CEIL2),), inner_u=(WALL, WIDTH - WALL))
    skin(clay, WEST, 0.0, DEPTH, 0.0, WALL_TOP, OPENINGS['west'], west_material,
         cuts=((DEPTH - CHIMNEY[3], DEPTH - CHIMNEY[2], DEPTH - WALL), (PLINTH, SHOP_TOP, CORNICE[-1][1], *bands)),
         inner=rooms_z, inner_u=(WALL, DEPTH - WALL), heads_below=SHOP_TOP)
    skin(clay, EAST, 0.0, DEPTH, 0.0, WALL_TOP, [], east_material, cuts=((WALL,), (PLINTH, SHOP_TOP)), inner=rooms_z, inner_u=(WALL, DEPTH - WALL))
    skin(clay, BACK, 0.0, WIDTH, 0.0, WALL_TOP, OPENINGS['back'], back_material, cuts=((), (PLINTH,)), inner=rooms_z, inner_u=(WALL, WIDTH - WALL))
    for face, key in ((FRONT, 'front'), (WEST, 'west'), (BACK, 'back')):
        for o in OPENINGS[key]:
            if o['kind'] == 'panel':
                continue
            if o['kind'] == 'door':
                door(clay, face, o)
                continue
            sash(clay, face, o)
            if o.get('dressed'):
                dressings(clay, face, o)
            else:
                flat_window_trim(clay, face, o)
    for x in COLONNETTES:
        colonnette(clay, x)
    upper_front(clay)


def upper_front(clay):
    """The street front above the shop: banded piers, the string course, small panels at the
    pier feet, the ornamental frieze with dentils, brackets at the piers, the stepped cornice,
    and pedestals with finials over the piers."""
    clay.box('stone', -.06, WIDTH, -.06, 0.0, SHOP_TOP, STRING)                 # returns on the lane, stops at the party wall
    for k, (a, b) in enumerate(PIERS):
        banded_block(clay, a, b, -PIER_OUT, 0.0, STRING, FRIEZE[0] - .15, skip='n')
        clay.box('stone', a - .03, min(b + .03, WIDTH), -PIER_OUT - .04, 0.0, FRIEZE[0] - .15, FRIEZE[0])  # capital, flush at the party wall
        clay.box('stone', a + .18, b - .18, -PIER_OUT - .015, -PIER_OUT, STRING + .12, STRING + .34)  # panel at the foot
        c = (a + b) / 2
        clay.box('stone', a, b, -PIER_OUT, 0.0, FRIEZE[0], FRIEZE[1])                                 # the frieze over the pier
        clay.box('stone', c - .17, c + .17, -.30, -PIER_OUT, FRIEZE[0], FRIEZE[0] + .25)              # bracket
        clay.box('stone', c - .20, c + .20, -.40, -PIER_OUT, FRIEZE[0] + .25, FRIEZE[1])
    for a, b in ((PIERS[0][1], PIERS[1][0]), (PIERS[1][1], PIERS[2][0])):
        clay.box('stone', a, b, -.05, 0.0, FRIEZE[0], FRIEZE[1])
        x = a + .25
        while x < b - .2:                                                       # rosettes
            FRONT.extrude(clay, 'stone', [(r6(x + .085 * math.cos(math.pi * j / 6)), r6(8.24 + .085 * math.sin(math.pi * j / 6))) for j in range(12)], .05, .085)
            x += .50
        x = a + .07
        while x < b - .05:                                                      # dentils
            clay.box('stone', x - .03, x + .03, -.11, -.05, FRIEZE[1] - .08, FRIEZE[1])
            x += .14
    for z0, z1, out in CORNICE:
        clay.box('stone', -out, WIDTH, -out, 0.0, z0, z1)
    for k, (a, b) in enumerate(PIERS):
        lo, hi = a - (.03 if k == 0 else 0.0), b                         # the east pedestal stops at the party wall
        banded_block(clay, lo, hi, -.14, WALL + .10, CORNICE[-1][1], PEDESTAL, bands=False)
        clay.box('stone', lo - .05, min(hi + .05, WIDTH), -.19, WALL + .15, PEDESTAL, CAP)
        c = (a + b) / 2
        pts = [(r6(c + FINIAL * math.cos(math.pi * j / 10)), r6(CAP + FINIAL * math.sin(math.pi * j / 10))) for j in range(11)]
        FRONT.extrude(clay, 'stone', pts, .12, -(WALL - .05))


# ---- shopfront ---------------------------------------------------------------------
def pilaster(clay, x0, x1):
    """A panelled cast-iron pilaster through the wall, its base, capital and a bracket over it
    under the shop cornice. At the party wall it stops flush with the line."""
    xb = x1 if x1 >= WIDTH else x1 + .04
    clay.box('shopfront', x0, x1, -.15, WALL, 0.0, SHOP_HEAD)
    clay.box('shopfront', x0 - .04, xb, -.19, WALL, 0.0, .40)
    clay.box('shopfront', x0 - .04, xb, -.19, WALL, SHOP_HEAD - .20, SHOP_HEAD)
    a, b, c, d = x0 + .12, x1 - .12, .58, SHOP_HEAD - .38
    for u0, u1, z0, z1 in ((a, b, c, c + .05), (a, b, d - .05, d), (a, a + .05, c, d), (b - .05, b, c, d)):
        clay.box('shopfront', u0, u1, -.17, -.15, z0, z1)
    m = (x0 + x1) / 2
    clay.box('shopfront', m - .15, m + .15, -.20, -.05, SHOP_HEAD, FASCIA - .20)
    clay.box('shopfront', m - .18, m + .18, -.33, -.05, FASCIA - .20, FASCIA)


def bulkhead(clay, face, u0, u1, n0, n1):
    """A panelled stall riser under a display window, with a moulded sill on it."""
    face.box(clay, 'shopfront', u0, u1, n0, n1, 0.0 if n1 > -.01 else GROUND, BULK)
    face.box(clay, 'shopfront', u0, u1, n1 - .03, n1 + .03, BULK - .02, BULK + .04)
    count = max(1, round((u1 - u0) / 1.0))
    span = (u1 - u0) / count
    for k in range(count):
        a, b = u0 + k * span + .10, u0 + (k + 1) * span - .10
        for p0, p1, z0, z1 in ((a, b, .18, .22), (a, b, BULK - .16, BULK - .12), (a, a + .04, .18, BULK - .12), (b - .04, b, .18, BULK - .12)):
            face.box(clay, 'shopfront', p0, p1, n1, n1 + .015, z0, z1)


def glazing(clay, face, u0, u1, n, posts=(True, True)):
    """Display glass from the bulkhead to the transom bar, a transom light above it with a
    centre mullion, and the head; posts at the ends."""
    face.quad(clay, 'glass', u0, u1, n, BULK + .04, TRANSOM[0])
    face.box(clay, 'shopfront', u0, u1, n - .07, n + .07, TRANSOM[0], TRANSOM[1])
    face.quad(clay, 'glass', u0, u1, n, TRANSOM[1], HEAD)
    m = (u0 + u1) / 2
    face.box(clay, 'shopfront', m - .03, m + .03, n - .06, n + .06, TRANSOM[1], HEAD)
    for u, flag in ((u0, posts[0]), (u1, posts[1])):
        if flag:
            face.box(clay, 'shopfront', u - .045, u + .045, n - .08, n + .08, BULK + .04, HEAD)


def shop_arch(clay, a, b):
    """An iron arch at the front of a recess: a rib along the arc, lacework of fine bars
    between it and the head, and a ring in each upper corner."""
    o = opening(a, b, GROUND, HEAD, 'arch', arch=(SPRING, CROWN - SPRING))
    pts, (cu, cz, radius, _) = arc(o, steps=32)
    rings = []                                                          # the rib, one continuous piece along the arc
    for u, z in pts:
        t = math.atan2(z - cz, u - cu)
        rings.append([tuple(r6(v) for v in FRONT.p(cu + rr * math.cos(t), n, cz + rr * math.sin(t)))
                      for rr, n in ((radius - .045, -.09), (radius + .045, -.09), (radius + .045, -.01), (radius - .045, -.01))])
    clay.loft('iron', rings)
    u = a + .06
    while u < b - .05:
        z = cz + math.sqrt(max(radius * radius - (u - cu) ** 2, 0.0))
        if HEAD - z > .05:
            clay.box('iron', u - .011, u + .011, -.06, -.04, z + .04, HEAD)
        u += .09
    for c in (a + .16, b - .16):
        z = (HEAD + cz + math.sqrt(max(radius * radius - (c - cu) ** 2, 0.0))) / 2
        r = min(.10, (HEAD - z) * .9)
        if r > .03:
            circle = [(r6(c + r * math.cos(math.pi * j / 6)), r6(z + r * math.sin(math.pi * j / 6))) for j in range(13)]
            for p, q in pairwise(circle):
                along_box(clay, 'iron', FRONT.p(p[0], -.07, p[1]), FRONT.p(q[0], -.07, q[1]), .03, .012, .012)
    clay.box('iron', a, b, -.07, -.03, HEAD - .04, HEAD)
    clay.box('shopfront', a, b, -.02, WALL, HEAD, SHOP_HEAD)


def shopfront(clay):
    for a, b in PIERS:
        pilaster(clay, a - (.03 if a == 0 else 0.0), b)
    for a, b in DISPLAYS:                                               # displays in the street line
        bulkhead(clay, FRONT, a, b, -WALL + .05, 0.0)
        glazing(clay, FRONT, a, b, -.10, posts=(a not in (PIERS[0][1], PIERS[1][1]), b not in (PIERS[1][0], PIERS[2][0])))
        clay.box('shopfront', a, b, -.02, WALL, HEAD, SHOP_HEAD)
    clay.box('shopfront', -.03, WIDTH, -.05, WALL, SHOP_HEAD, FASCIA)                           # fascia, stopping at the party wall
    for a, b in ((PIERS[0][1], PIERS[1][0]), (PIERS[1][1], PIERS[2][0])):                        # its sign panel moulding
        for u0, u1, z0, z1 in ((a + .25, b - .25, SHOP_HEAD + .12, SHOP_HEAD + .16), (a + .25, b - .25, FASCIA - .16, FASCIA - .12),
                               (a + .25, a + .29, SHOP_HEAD + .12, FASCIA - .12), (b - .29, b - .25, SHOP_HEAD + .12, FASCIA - .12)):
            clay.box('shopfront', u0, u1, -.07, -.05, z0, z1)
    for z0, z1, out in ((FASCIA, FASCIA + .13, .15), (FASCIA + .13, FASCIA + .27, .25), (FASCIA + .27, SHOP_TOP, .35)):
        clay.box('shopfront', -out, WIDTH, -out, WALL, z0, z1)
    x = .20
    while x < WIDTH - .1:                                                                      # modillions
        if not any(a - .2 < x < b + .2 for a, b in PIERS[1:2]):
            clay.box('shopfront', x - .03, x + .03, -.13, -.05, FASCIA - .06, FASCIA)
        x += .30
    left_entry(clay)
    lobby(clay)
    for a, b in ARCHES:
        shop_arch(clay, a, b)


def recess_floor(clay, a, b, depth):
    clay.quad('mosaic', (a, 0.0, GROUND), (b, 0.0, GROUND), (b, depth, GROUND), (a, depth, GROUND), facing=(0, 0, 1))
    for k in range(1, int(depth / .30) + 1):                                    # a border and tile lines
        y = min(k * .30, depth - .06)
        clay.quad('stone', (a + .06, y - .012, GROUND + .002), (b - .06, y - .012, GROUND + .002), (b - .06, y + .012, GROUND + .002), (a + .06, y + .012, GROUND + .002), facing=(0, 0, 1))
    clay.quad('stone', (a, 0.0, 0.0), (b, 0.0, 0.0), (b, 0.0, GROUND), (a, 0.0, GROUND), facing=(0, -1, 0))
    clay.box('interior', a, b, WALL, depth, HEAD, CEIL1 - .01)                    # the recess soffit and its bulkhead
    clay.quad('interior', (a, 0.0, HEAD - .04), (b, 0.0, HEAD - .04), (b, WALL, HEAD - .04), (a, WALL, HEAD - .04), facing=(0, 0, -1))


def shop_door(clay, face, u0, u1, n, leaves):
    """Glazed timber doors at the back of a recess, with a transom light over them."""
    span = (u1 - u0) / leaves
    for k in range(leaves):
        a, b = u0 + k * span, u0 + (k + 1) * span
        face.box(clay, 'shopfront', a, b, n - .05, n, GROUND, 2.45)
        face.quad(clay, 'glass', a + .12, b - .12, n + .001, 1.00, 2.30)
        face.box(clay, 'shopfront', a + .14, b - .14, n, n + .012, .35, .40)
        face.box(clay, 'shopfront', a + .14, b - .14, n, n + .012, .80, .85)
    face.box(clay, 'shopfront', u0 - .06, u1 + .06, n - .06, n + .02, 2.45, 2.55)
    face.quad(clay, 'glass', u0, u1, n - .03, 2.55, TRANSOM[0])


def left_entry(clay):
    """The left shop's recessed entry: display returns on both sides, a door and a display
    screen at the back, a tiled floor and a soffit over it."""
    a, b, depth = LEFT_ENTRY
    recess_floor(clay, a, b, depth)
    for face in (Face((a, 0.0), (0.0, 1.0)), Face((b, depth), (0.0, -1.0))):    # the returns, seen from the recess
        bulkhead(clay, face, .08, depth, -.30, 0.0)
        glazing(clay, face, .08, depth - .04, -.08)
    clay.box('shopfront', a - .08, a + .08, -.08, .08, 0.0, HEAD)                 # corner posts
    clay.box('shopfront', b - .08, b + .08, -.08, .08, 0.0, HEAD)
    screen = Face((a, depth), (1.0, 0.0))     # the back of the recess, facing the street
    shop_door(clay, screen, .15, 1.15, 0.0, 1)
    bulkhead(clay, screen, 1.25, b - a, -.30, 0.0)
    glazing(clay, screen, 1.25, b - a - .04, -.08, posts=(True, False))
    screen.box(clay, 'shopfront', 0.0, b - a, -.07, .07, TRANSOM[0], TRANSOM[1])
    screen.quad(clay, 'glass', 0.0, 1.25, -.03, TRANSOM[1], HEAD)


def lobby(clay):
    """The right shop's lobby behind two arches: a solid return to the west, a display return
    to the east, double doors and a display at the back, and the iron column."""
    a, b, depth = LOBBY
    recess_floor(clay, a, b, depth)
    clay.box('shopfront', PARTITION[0], a, WALL, depth, 0.0, HEAD)                 # west return
    er = Face((b, depth), (0.0, -1.0))
    bulkhead(clay, er, .0, depth - .08, -.30, 0.0)
    glazing(clay, er, .0, depth - .08, -.08)
    clay.box('shopfront', b - .08, b + .08, -.08, .08, 0.0, HEAD)
    back = Face((a, depth), (1.0, 0.0))
    shop_door(clay, back, .20, 1.70, 0.0, 2)
    bulkhead(clay, back, 1.80, b - a, -.30, 0.0)
    glazing(clay, back, 1.80, b - a - .04, -.08, posts=(True, False))
    back.box(clay, 'shopfront', 0.0, b - a, -.07, .07, TRANSOM[0], TRANSOM[1])
    back.quad(clay, 'glass', 0.0, 1.80, -.03, TRANSOM[1], HEAD)
    clay.box('iron', COLUMN - .12, COLUMN + .12, -.10, .14, GROUND, .45)
    clay.cylinder('iron', COLUMN, .02, .45, SPRING - .20, .085, steps=16)
    clay.box('iron', COLUMN - .14, COLUMN + .14, -.12, .16, SPRING - .20, SPRING)


# ---- roof ------------------------------------------------------------------------
I0, I1, J0, J1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
RC = WALL + OUTER_RUN                               # the ridges' line in both ranges
RIDGE = round(EAVE + OUTER_RUN * math.tan(math.radians(OUTER_PITCH)), 4)
EX, BY = I1 - EAST_RUN, J1 - BACK_RUN               # where the ridges end at the hipped ends


def roof_faces():
    e, r = EAVE, RIDGE
    return {
        'front': [(I0, J0, e), (I1, J0, e), (EX, RC, r), (RC, RC, r)],
        'east_hip': [(I1, J0, e), (I1, RANGE, e), (EX, RC, r)],
        'front_back': [(I1, RANGE, e), (RANGE, RANGE, e), (RC, RC, r), (EX, RC, r)],
        'west_east': [(RANGE, RANGE, e), (RANGE, J1, e), (RC, BY, r), (RC, RC, r)],
        'back_hip': [(RANGE, J1, e), (I0, J1, e), (RC, BY, r)],
        'west': [(I0, J1, e), (I0, J0, e), (RC, RC, r), (RC, BY, r)],
    }


def plane(pts):
    n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))
    if n[2] < 0:
        n = (-n[0], -n[1], -n[2])
    n = unit(n)
    a = pts[0]

    def z(x, y):
        return a[2] - (n[0] * (x - a[0]) + n[1] * (y - a[1])) / n[2]
    return n, z


def on_roof(pts, x, y, lift=0.0):
    n, z = plane(pts)
    return (r6(x + n[0] * lift), r6(y + n[1] * lift), r6(z(x, y) + n[2] * lift))


def ribs(clay, pts, pitch=.16, width=.03, lift=.012):
    """Corrugation ribs down the fall line of one roof face, clipped to it."""
    n, z = plane(pts)
    g = unit((n[0], n[1], 0.0))                      # downhill in plan
    p = (-g[1], g[0])
    ring = [(q[0], q[1]) for q in pts]
    lo = min(q[0] * p[0] + q[1] * p[1] for q in ring)
    hi = max(q[0] * p[0] + q[1] * p[1] for q in ring)
    s = math.ceil(lo / pitch) * pitch
    while s < hi - 1e-6:
        hits = []
        for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
            sa, sb = ax * p[0] + ay * p[1] - s, bx * p[0] + by * p[1] - s
            if sa * sb <= 0 and abs(sa - sb) > 1e-12:
                t = sa / (sa - sb)
                qx, qy = ax + t * (bx - ax), ay + t * (by - ay)
                hits.append(qx * g[0] + qy * g[1])
        if len(hits) >= 2 and max(hits) - min(hits) > .05:
            t0, t1 = min(hits) + .02, max(hits) - .02
            corners = []
            for t, side in ((t0, -1), (t1, -1), (t1, 1), (t0, 1)):
                x = s * p[0] + t * g[0] + side * width / 2 * p[0]
                y = s * p[1] + t * g[1] + side * width / 2 * p[1]
                corners.append((r6(x + n[0] * lift), r6(y + n[1] * lift), r6(z(x, y) + n[2] * lift)))
            clay.quad('rib', *corners, facing=n)
        s += pitch


def roof(clay):
    """The L of hipped corrugated-iron ranges behind the parapet: ribs, ridge and hip
    flashings, the valley; the gravel deck with its brick upstand, hatches and vents; the
    parapets' inner faces and the coping."""
    faces = roof_faces()
    for pts in faces.values():
        n, _ = plane(pts)
        clay.polygon('roofing', pts, facing=n)
        ribs(clay, pts)
    e, r = EAVE, RIDGE
    caps = [((RC, RC, r), (EX, RC, r)), ((RC, RC, r), (RC, BY, r)), ((I0, J0, e), (RC, RC, r)), ((I1, J0, e), (EX, RC, r)),
            ((I1, RANGE, e), (EX, RC, r)), ((RANGE, J1, e), (RC, BY, r)), ((I0, J1, e), (RC, BY, r))]
    for a, b in caps:
        along_box(clay, 'metal', a, b, .20, -.01, .05)
    along_box(clay, 'metal', (RANGE, RANGE, e), (RC, RC, r), .34, .02, .006)        # valley gutter
    clay.quad('deck', (RANGE, RANGE, e), (I1, RANGE, e), (I1, J1, e), (RANGE, J1, e), facing=(0, 0, 1))
    for (ax, ay), (bx, by), f in (((I0, J0), (I1, J0), (0, 1, 0)), ((I1, J0), (I1, J1), (-1, 0, 0)), ((I1, J1), (I0, J1), (0, -1, 0)), ((I0, J1), (I0, J0), (1, 0, 0))):
        clay.quad('brick', (ax, ay, e), (bx, by, e), (bx, by, WALL_TOP), (ax, ay, WALL_TOP), facing=f)
    c = .05
    clay.box('stone', -c, WIDTH, -c, WALL + c, WALL_TOP, COPING)
    clay.box('stone', WIDTH - WALL - c, WIDTH, WALL + c, DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WALL + c, WALL + c, CHIMNEY[2], WALL_TOP, COPING)
    clay.box('stone', -c, WALL + c, CHIMNEY[3], DEPTH - WALL - c, WALL_TOP, COPING)
    clay.box('stone', -c, WIDTH, DEPTH - WALL - c, DEPTH + c, WALL_TOP, COPING)
    for x0, x1 in ((-c, .50 - c), (WIDTH - .50, WIDTH)):                              # caps on the back corners, flush at the party wall
        clay.box('stone', x0, x1, DEPTH - .50 + c, DEPTH + c, COPING, COPING + .18)
    chimney(clay)
    deck_items(clay, faces)


FLUE = (CHIMNEY[0] + .22, CHIMNEY[1] - .22, CHIMNEY[2] + .30, CHIMNEY[3] - .30)   # the open flue in the top of the stack
FLUE_DEPTH = .30


def chimney(clay):
    """The stack on the lane wall with a stone band, a corbelled head and a stone cap, open
    over a flue lined in dark brick FLUE_DEPTH deep."""
    x0, x1, y0, y1, top = CHIMNEY
    fx0, fx1, fy0, fy1 = FLUE
    banded_block(clay, x0, x1, y0, y1, CORNICE[-1][1], top, bands=False)
    clay.box('stone', x0 - .06, x1 + .06, y0 - .06, y1 + .06, top, top + .15)
    banded_block(clay, x0, x1, y0, y1, top + .15, top + .40, bands=False, flue=FLUE)
    z1 = top + .50
    for a, b, c, d in ((x0 - .05, fx0, y0 - .05, y1 + .05), (fx1, x1 + .05, y0 - .05, y1 + .05), (fx0, fx1, y0 - .05, fy0), (fx0, fx1, fy1, y1 + .05)):
        clay.box('stone', a, b, c, d, top + .40, z1)                               # the cap, round the flue
    zf, zt = z1 - FLUE_DEPTH, top + .40                                             # the lining, below the cap's own reveal
    clay.quad('brick_dark', (fx0, fy0, zf), (fx1, fy0, zf), (fx1, fy1, zf), (fx0, fy1, zf), facing=(0, 0, 1))
    clay.quad('brick_dark', (fx0, fy0, zf), (fx1, fy0, zf), (fx1, fy0, zt), (fx0, fy0, zt), facing=(0, 1, 0))
    clay.quad('brick_dark', (fx0, fy1, zf), (fx1, fy1, zf), (fx1, fy1, zt), (fx0, fy1, zt), facing=(0, -1, 0))
    clay.quad('brick_dark', (fx0, fy0, zf), (fx0, fy1, zf), (fx0, fy1, zt), (fx0, fy0, zt), facing=(1, 0, 0))
    clay.quad('brick_dark', (fx1, fy0, zf), (fx1, fy1, zf), (fx1, fy1, zt), (fx1, fy0, zt), facing=(-1, 0, 0))


def wedge(clay, role, x0, x1, y0, y1, z0, zs, zn):
    """A box whose top slopes from zs on its south edge to zn on its north edge."""
    s, n = [(x0, y0, z0), (x1, y0, z0), (x1, y0, zs), (x0, y0, zs)], [(x0, y1, z0), (x1, y1, z0), (x1, y1, zn), (x0, y1, zn)]
    clay.loft(role, [[(p[0], p[1], p[2]) for p in s], [(p[0], p[1], p[2]) for p in n]])


def skylight(clay, pts, x0, x1, y0, y1):
    """A glazed skylight in a metal curb on a roof face."""
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    low = [on_roof(pts, x, y, -.02) for x, y in corners]
    high = [on_roof(pts, x, y, .10) for x, y in corners]
    clay.loft('metal', [low, high])
    g = [on_roof(pts, x, y, .105) for x, y in ((x0 + .07, y0 + .07), (x1 - .07, y0 + .07), (x1 - .07, y1 - .07), (x0 + .07, y1 - .07))]
    n, _ = plane(pts)
    clay.quad('glass', *g, facing=n)


def turbine(clay, x, y, z0, throat, height, radius):
    clay.cylinder('metal', x, y, z0, z0 + throat, radius * .45, steps=12)
    clay.cylinder('metal', x, y, z0 + throat, z0 + throat + height, radius, steps=16)
    clay.cylinder('metal', x, y, z0 + throat + height, z0 + throat + height + .07, radius * .7, steps=12)
    for k in range(16):                                                            # vanes
        t = 2 * math.pi * (k + .5) / 16
        clay.box('rib', x + radius * math.cos(t) - .012, x + radius * math.cos(t) + .012, y + radius * math.sin(t) - .012, y + radius * math.sin(t) + .012,
                 z0 + throat + .03, z0 + throat + height - .03)


def deck_items(clay, faces):
    e = EAVE
    banded_block(clay, 9.50, I1, 9.60, 9.85, e, e + 1.10, skip='e', bands=False)     # brick upstand across the deck
    clay.box('metal', 8.30, 9.30, 8.20, 9.30, e, e + .45)                          # roof hatch
    clay.box('metal', 8.25, 9.35, 8.15, 9.35, e + .45, e + .50)
    for x in (8.45, 8.85):                                                       # its grab rail
        clay.box('metal', x - .02, x + .02, 9.38, 9.42, e, e + 1.05)
    along_box(clay, 'metal', (8.43, 9.40, e + 1.05), (8.87, 9.40, e + 1.05), .04, .02, .02)
    wedge(clay, 'metal', 7.45, 8.45, 13.70, 15.40, e, e + .35, e + .70)              # smoke hatch with a sloping lid
    clay.box('metal', 8.70, 9.50, 16.20, 17.00, e, e + .55)                        # box vent
    clay.box('metal', 8.65, 9.55, 16.15, 17.05, e + .55, e + .62)
    turbine(clay, 9.55, 13.90, e, .25, .40, .30)
    turbine(clay, 13.10, 11.00, e, 1.00, .30, .20)
    z = on_roof(faces['front_back'], 11.55, 6.40)[2]
    clay.cylinder('metal', 11.55, 6.40, z - .10, z + .35, .08, steps=12)                     # mushroom vent
    clay.cylinder('metal', 11.55, 6.40, z + .35, z + .47, .22, steps=16)
    clay.cylinder('metal', 12.40, 9.95, e, e + 1.45, .045, steps=10)                  # vent pipe against the upstand
    skylight(clay, faces['west_east'], 4.40, 5.90, 7.80, 9.20)
    skylight(clay, faces['front_back'], 9.60, 10.70, 5.00, 6.60)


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


# ---- site and rooms --------------------------------------------------------------
def site(clay):
    clay.box('paving', 0.0, WIDTH, -APRON, 0.0, 0.0, .02)
    x = 1.20
    while x < WIDTH - .5:                                                       # paving joints
        clay.quad('mortar', (x - .006, -APRON, .021), (x + .006, -APRON, .021), (x + .006, 0.0, .021), (x - .006, 0.0, .021), facing=(0, 0, 1))
        x += 1.20


def rooms(clay):
    """Two shops side by side and two upper suites, with floors, ceilings and partitions, so
    every window looks into a room."""
    a, b, d1 = LEFT_ENTRY
    _, lb, d2 = LOBBY
    shop_floor = [(I0, a, .30, J1), (a, b, d1, J1), (b, PARTITION[0], .30, J1),
                  (PARTITION[1], I1, d2, J1), (lb, I1, .30, d2)]
    for x0, x1, y0, y1 in shop_floor:
        clay.quad('floor', (x0, y0, GROUND), (x1, y0, GROUND), (x1, y1, GROUND), (x0, y1, GROUND), facing=(0, 0, 1))
    for z, f in ((CEIL1, -1), (CEIL2, -1), (STRING, 1)):
        role = 'floor' if f > 0 else 'interior'
        clay.quad(role, (I0, J0, z), (I1, J0, z), (I1, J1, z), (I0, J1, z), facing=(0, 0, f))
    clay.box('interior', PARTITION[0], PARTITION[1], d2, J1, GROUND, CEIL1)
    clay.box('interior', PARTITION[0], PARTITION[1], WALL, d2, HEAD, CEIL1)        # above the lobby's west return, which is the partition below
    clay.box('interior', PARTITION[0], PARTITION[1], J0, J1, STRING, CEIL2)
    for x0, x1, gap in ((I0, PARTITION[0], (3.00, 3.90)), (PARTITION[1], I1, (11.00, 11.90))):   # front rooms upstairs
        for u0, u1 in ((x0, gap[0]), (gap[1], x1)):
            clay.box('interior', u0, u1, 6.00, 6.12, STRING, CEIL2)
        clay.box('interior', gap[0], gap[1], 6.00, 6.12, STRING + 2.10, CEIL2)
    for x0, x1, gap in ((I0, PARTITION[0], (5.20, 6.20)), (PARTITION[1], I1, (12.40, 13.40))):   # back rooms behind the shops
        for u0, u1 in ((x0, gap[0]), (gap[1], x1)):
            clay.box('interior', u0, u1, 13.00, 13.12, GROUND, CEIL1)
        clay.box('interior', gap[0], gap[1], 13.00, 13.12, GROUND + 2.20, CEIL1)


def build():
    clay = Clay()
    walls(clay)
    shopfront(clay)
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


CAMERAS = ('front', 'front_corner', 'aerial', 'top', 'left_side', 'right_side', 'rear', 'rear_side', 'facade_close', 'shopfront_close',
           'window_close', 'entrance_contact', 'cornice_close', 'lane_close', 'roof_contact', 'match_front', 'match_oblique', 'match_top')


def entrances():
    a, _, d1 = LEFT_ENTRY
    la, _, d2 = LOBBY
    doors = [{'kind': 'shop door', 'facade': 'street', 'centre_xy_m': [round(a + .65, 3), d1], 'route_direction': [0, -1],
              'clear_width_m': .90, 'door_height_m': 2.30, 'threshold_top_m': GROUND, 'rise_m': GROUND,
              'note': 'a glazed door at the back of the recessed entry; one 0.15 m step up from the paving at the recess front'},
             {'kind': 'shop doors', 'facade': 'street', 'centre_xy_m': [round(la + .95, 3), d2], 'route_direction': [0, -1],
              'clear_width_m': 1.40, 'door_height_m': 2.30, 'threshold_top_m': GROUND, 'rise_m': GROUND,
              'note': 'a pair of glazed doors at the back of the lobby; one 0.15 m step up from the paving at the lobby front'}]
    for x0, x1 in BACK_DOORS:
        doors.append({'kind': 'back door', 'facade': 'back', 'centre_xy_m': [round((x0 + x1) / 2, 3), DEPTH], 'route_direction': [0, 1],
                      'clear_width_m': .90, 'door_height_m': 2.20, 'threshold_top_m': GROUND, 'rise_m': GROUND, 'note': 'inferred'})
    return doors


def prework(candidate):
    return {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'variant_index': INDEX, 'state': 'prework', 'keeper_claimed': False,
        'runtime_seed_allowed': False, 'sources': source_lock(),
        'gate_a': {'front_oblique_top_coherent': True,
                   'note': 'The street view, oblique and roof view show one building: the same banded two-storey front with six arched windows in pairs and singles, the green shopfront of two shops, the parapet with three pedestals, the banded lane wall with its chimney, and the hipped iron roof round a deck.'},
        'measurement_contract': {
            'dimensions_m': {'width': WIDTH, 'depth': DEPTH, 'wall': WALL, 'shop_head': SHOP_HEAD, 'shop_cornice_top': SHOP_TOP, 'upper_floor': STRING,
                             'frieze': list(FRIEZE), 'cornice_top': CORNICE[-1][1], 'eaves': EAVE, 'parapet_brick_top': WALL_TOP, 'coping': COPING,
                             'pedestal_top': PEDESTAL, 'ridge': RIDGE, 'street_and_lane_pitch_deg': OUTER_PITCH, 'piers': [list(p) for p in PIERS],
                             'upper_windows': [list(w) for w in UPPER], 'upper_sill': UP_SILL, 'upper_spring': UP_SPRING,
                             'bands': [list(b) for b in BANDS], 'chimney': list(CHIMNEY)},
            'storeys': 2, 'storey_policy': 'fixed_authored_assembly',
            'scale_basis': ('No image carries a scale. The catalogue allows 6 to 15 m of frontage and 14 to 25 m of depth. A pinhole camera pair fitted '
                            'jointly to the street view (front corners at grade, shop cornice, frieze and parapet, and the far edge of the lane wall) and the '
                            'oblique (front and back corners) with the shop cornice held at 4.60 m gives a frontage of 15.0 m, a depth of 18.2 m, a frieze '
                            'cornice at 8.84 m and a parapet at 9.81 m. Windows, piers, entries and bands were then read off the street view by back-projection '
                            'onto the facade plane, and the lane windows and chimney off the oblique.'),
            'source_measurements': {
                'front': ['Street view from across the street, south-west of the building, looking along the lane wall and the front.',
                          'Ground floor: two shops between four green pilasters; on the left a display, a recessed entry under an arch of iron lacework and a display; on the right a lobby behind two arches with a column between them, and a display.',
                          'Upper floor: six round-arched windows 1.0 m wide, sills at 5.3 m and crowns at 7.35 m, a pair, a single, a single and a pair, symmetrical about the middle pier; twisted colonnettes between the pairs.',
                          'Red brick with cream bands three courses deep, measured: about 0.78 m apart below the shop cornice on the lane wall, irregular between 5.1 and 7.9 m on the front; banded piers at the ends and the middle; frieze 8.0 to 8.55 m, cornice to 8.95 m, parapet to 9.8 m, pedestals to about 10.3 m.',
                          'The lane wall shows no openings in its first 9.8 m or so, as far as the neighbour in front of it allows; the chimney rises from it about 7 m back.'],
                'oblique': ['High view from the south-west over the lane.',
                            'The lane wall has three round-arched windows on the ground floor and two flat-headed windows above, the first pair about 9 m back.',
                            'Behind the parapet, a hipped roof of corrugated iron in an L along the front and the lane side, round a gravel deck with a brick upstand, a hatch, a smoke hatch and vents.'],
                'top': ['Steep view from above, street at the bottom. The front range is hipped at its east end, the lane range at its back end; the deck fills the back-east quarter; skylights in the slopes facing the deck; the chimney on the west parapet.']},
            'source_conflicts': ['Roof. The catalogue says a concealed flat roof behind the parapet; the oblique and roof view show hipped corrugated-iron ranges in an L round a flat deck. The images govern.',
                                 'Frontage. The catalogue suggests 10 m; the fit gives 15 m, the catalogue maximum, with six windows at ordinary widths. Built 15 m.',
                                 'Chimney position. The street view puts the chimney about 6 to 8 m back, the oblique about 5 to 7 m, the roof view about 8 to 10 m. Built 6.65 to 7.85 m.',
                                 'Lane windows. The oblique puts the first pair near 9 m back; the street view shows plain wall to about 9.8 m. Built at 9.7 m, within the oblique fit\'s known error toward the back (about 5 percent of depth).',
                                 'Roof pitch. The street and lane slopes read steeper than the slopes falling to the deck in the oblique, and the ridges stand nearer the street and the lane than the deck in the roof view. Built 28 degrees outside with the ridges 3.1 m in; the inner slopes run 4.1 m to the deck edge.'],
            'hidden_assumptions': ['The east wall is a party wall, plain brick without bands or openings: a lower neighbour stands against it in the street view and oblique.',
                                   'The back wall is inferred: plain brick with a back door for each shop, two ground-floor windows and four upper windows.',
                                   'Inside: two shops divided at the middle pier with back rooms, and two upper suites with front rooms.',
                                   'The street, cars, trees, people and neighbours belong to the site; only the footpath paving is modelled.']},
        'roof_contract': {'form': 'L-shaped hipped corrugated-iron roof behind a parapet, round a gravel deck', 'street_and_lane_pitch_deg': OUTER_PITCH,
                          'note': 'the street and lane slopes rise 2.75 m to the ridges; the slopes falling to the deck run about 4.1 m, so they are flatter',
                          'weathering': 'one closed roof; the coping covers the parapets; flashings on every ridge and hip and a gutter in the valley'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed joints on every brick and cream face and head joints on the lane wall below the shop cornice are thin geometry strips; corrugations are rib strips',
                              'calibration': 'brick, cream and shopfront green were set by rendering the fitted views and comparing median colours with the street view and oblique under similar light; the brick sits between the two references, which are lit differently'},
        'identity_contract': ['two-storey Victorian commercial block of red brick banded in cream', 'green cast-iron shopfront of two shops between four pilasters, recessed entries under arches of iron lacework',
                              'six round-arched upper windows (pair, single, single, pair) with cream archivolts, keystones and twisted colonnettes',
                              'ornamental frieze, bracketed stepped cornice, brick parapet with sunk panels and three pedestals with finials',
                              'banded lane wall with arched windows and a chimney', 'hipped corrugated-iron roof in an L round a gravel deck'],
        'programme_contract': {'storeys': 2, 'use': 'two shops with offices or flats above'},
        'contact_contract': {'base_datum_m': 0.0, 'lowest_geometry_m': 0.0, 'threshold_rise_m': GROUND,
                             'ground': 'footpath paving 20 mm high, 2.5 m deep, along the street; nothing below grade'},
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
        'storeys': 2,
        'entrances': {'doors': entrances()},
    }
    (out / 'build-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    (out / 'prework-manifest.json').write_text(json.dumps(prework(candidate), indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'candidate': candidate, 'native_dimensions_m': report['native_dimensions_m'], 'triangles': report['model']['triangles'],
                      'bytes': len(data), 'sha256': report['model']['sha256']}))


if __name__ == '__main__':
    main()
