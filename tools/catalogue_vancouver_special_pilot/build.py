"""Build the Original 1970s Vancouver Special as an RLASM 6.1 architectural-clay GLB.

Exact variant: `vancouver_special` / `special_original_1970s` (variant 0). The three locked
images show a two-storey box on a corner lot under a very shallow front gable: a brick
ground floor raised five risers above grade, a cream stucco upper storey whose west bay
stands a little forward of the brick, a shallow balcony with a picket rail in front of
sliding doors on the wall east of the bay, wide eaves with exposed outlookers under the front rake, and side and front
entrances reached by short concrete stairs. The model is plain constructive geometry
written with the shared `clay_kit`; nothing here needs Blender.

    python3 tools/catalogue_vancouver_special_pilot/build.py --output <new directory> --version <n>

The output directory must not exist: RLASM never overwrites a candidate. The GLB, its
renders and boards are review material and stay outside Git until a person activates them.

Frame: x east along the street front, y north from the street toward the back, z up,
metres. The side street runs along the east side (x = WIDTH). Grade is z = 0. The brick
face of the ground floor is y = 0; the upper storey's west bay stands CANTILEVER in front of it
and the rest of the upper storey stands on the brick plane.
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

SLUG = 'vancouver-special-1970s'
ARCHETYPE, VARIANT, INDEX = 'vancouver_special', 'special_original_1970s', 0
TITLE = 'Original 1970s'
SOURCE_DIR = 'frontend/public/archetypes/buildings/vancouver-special'
SOURCES = {'front': f'variant_{INDEX}.png', 'oblique': f'variant_{INDEX}_angle_60.jpg', 'top': f'variant_{INDEX}_angle_90.jpg'}

# ---- measured contract (metres) ------------------------------------------------
WIDTH, DEPTH = 11.50, 12.50      # the brick ground floor: street front by depth
CANTILEVER = .30                 # the upper storey's west bay stands this far in front of the brick
BAY = 4.40                       # the bay runs from the west corner to here; east of it the upper wall is on the brick plane
WALL = .30                       # outer face to inner face
FOUNDATION = .90                 # exposed concrete on the side and back faces; the brick runs to grade at the front
FLOOR1 = .82                     # ground floor: five risers of 0.164 above grade
SOFFIT = 3.20                    # top of the brick; underside of the upper storey's overhang and of the balcony slab
FLOOR2 = 3.45                    # upper floor
DECK = 3.40                      # balcony deck
PLATE = 6.10                     # top of the side and back walls; the eave soffits
PITCH = 2.2 / 12                 # 2.2 in 12: the very shallow front gable
OVERHANG = .60                   # eaves on every side, out from the wall below
EAVE_TOP = 6.40                  # roof edge at the side eaves; the fascia runs from PLATE up to here
ROOF_T = .25                     # roof deck depth at the rakes, measured vertically
RAKE_FASCIA = .30                # depth of the rake fascia board, measured vertically
BALCONY = (BAY, WIDTH, .95)      # x from, x to, and its depth in front of the wall behind it
RAIL = 1.07                      # balcony guard height above the deck (exterior guard over 1.8 m)
LOW_RAIL = .92                   # landing and stair guards, under 1.8 m above grade
LANDING = (4.45, 6.70, 1.30)     # front landing: x from, x to, depth out from the brick
RISE, TREAD, STEPS = .16, .28, 4   # every stair: four steps below a landing at 0.80, so five risers to the door
SIDE = (7.40, 8.70, 1.10)        # east door landing: y from, y to, and its width out from the wall
BACK_STEP = (2.40, 4.00, 1.20)   # back door landing: x from, x to, depth out from the back wall
DOOR_W = 1.05                    # side and back door openings: about 0.81 m clear
WALK = 1.10                      # concrete walks
WALK_END = -2.60                 # the walks stop here, at the front edge of the model
COURSE = .076                    # brick course; a mortar bed joint 10 mm high marks each one
SHINGLE = .14                    # shingle course exposure along the slope

PALETTE = {  # role -> flat colour (sRGB), in node order
    'walk': {'colour': '#a9a59d', 'module': 'site walks'},
    'concrete': {'colour': '#b9b4aa', 'module': 'foundation, landings and stairs'},
    'brick': {'colour': '#a2603f', 'module': 'brick ground floor'},
    'mortar': {'colour': '#c8b49f', 'module': 'brick ground floor'},
    'stucco': {'colour': '#ebe6dc', 'module': 'stucco walls and soffits'},
    'fascia': {'colour': '#9a8264', 'module': 'fascia and outlookers'},
    'frame': {'colour': '#6a6157', 'module': 'window and door frames', 'roughness': .5},
    'door': {'colour': '#f1eee7', 'module': 'front door'},
    'rail': {'colour': '#bdb8ae', 'module': 'aluminium railings', 'roughness': .45},
    'gutter': {'colour': '#6f6b66', 'module': 'gutters and downpipes', 'roughness': .5},
    'fixture': {'colour': '#2f2c29', 'module': 'lamps and mailbox', 'roughness': .5},
    'deck': {'colour': '#a8a59f', 'module': 'balcony'},
    'roofing': {'colour': '#56524e', 'module': 'roof'},
    'shingle_line': {'colour': '#403d3a', 'module': 'roof'},
    'floor': {'colour': '#8a7258', 'module': 'rooms'},
    'interior': {'colour': '#d9d3c7', 'module': 'rooms'},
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


FRONT_G = Face((0.0, 0.0), (1.0, 0.0))                 # the brick plane: the ground floor, and the upper storey east of the bay
FRONT_U = Face((0.0, -CANTILEVER), (1.0, 0.0))         # the upper storey's projecting west bay
EAST = Face((WIDTH, 0.0), (0.0, 1.0))                  # u = y
BACK = Face((WIDTH, DEPTH), (-1.0, 0.0))               # u = WIDTH - x
WEST = Face((0.0, DEPTH), (0.0, -1.0))                 # u = DEPTH - y


# ---- openings -------------------------------------------------------------------
def opening(u0, u1, z0, z1, kind, **extra):
    return {'u': (u0, u1), 'z': (z0, z1), 'kind': kind, **extra}


SILL, HEAD = 1.65, 2.95          # ground-floor window sill and head
USILL, UHEAD = 4.65, 5.75        # upper window sill and head
SIDE_SILL = 1.95                 # side and back ground-floor windows sit higher
E_SILL = 4.75
C = CANTILEVER

OPENINGS = {
    'front_ground': [opening(1.15, 3.60, SILL, HEAD, 'window', mullions=(1.97, 2.79)),
                     opening(4.55, 6.60, FLOOR1, HEAD, 'entry', mullions=(5.32, 6.24), leaf=(5.32, 6.24)),
                     opening(7.75, 10.65, SILL, HEAD, 'window', mullions=(8.72, 9.69))],
    'bay': [opening(.80, 3.30, USILL, UHEAD, 'window', mullions=(1.35, 2.75))],
    'front_upper': [opening(5.30, 6.70, USILL, UHEAD, 'window'),
                    opening(7.85, 10.75, FLOOR2, UHEAD, 'slider', mullions=(8.82, 9.79))],
    'east': [opening(4.70, 5.90, E_SILL, UHEAD, 'window'), opening(7.30, 8.80, E_SILL, UHEAD, 'window', mullions=(8.05,)),
             opening(4.70, 5.90, SIDE_SILL, HEAD, 'window'), opening(7.50, 7.50 + DOOR_W, FLOOR1, 2.85, 'door')],
    'back': [opening(1.50, 3.00, USILL, UHEAD, 'window', mullions=(2.25,)), opening(7.50, 9.00, USILL, UHEAD, 'window', mullions=(8.25,)),
             opening(1.50, 3.00, SIDE_SILL, HEAD, 'window'), opening(WIDTH - (BACK_STEP[0] + BACK_STEP[1] + DOOR_W) / 2, WIDTH - (BACK_STEP[0] + BACK_STEP[1] - DOOR_W) / 2, FLOOR1, 2.85, 'door')],
    'west': [opening(3.00, 4.20, E_SILL, UHEAD, 'window'), opening(7.50, 8.70, E_SILL, UHEAD, 'window'),
             opening(3.00, 4.20, SIDE_SILL, HEAD, 'window'), opening(7.50, 8.70, SIDE_SILL, HEAD, 'window')],
}


def inside(o, u, z):
    (a, b), (c, d) = o['u'], o['z']
    return a - 1e-9 <= u <= b + 1e-9 and c - 1e-9 <= z <= d + 1e-9


def skin(clay, face, u0, u1, z0, z1, openings, material, cuts=((), ()), inner=(None, None), thick=WALL, inner_u=None):
    """One wall as a grid of faces. `material(u, z)` gives (role, proud) for the outer face
    of each cell, or (None, 0) where there is no wall. Every cell edge is shared with its
    neighbour, so no hairline shows. Openings get reveals of the wall's own thickness, cut
    through every layer; `inner` limits the interior face in z and `inner_u` in u."""
    iu0, iu1 = inner_u or (u0, u1)
    us = sorted({u0, u1, *(v for o in openings for v in o['u']), *(v for v in (*cuts[0], iu0, iu1) if u0 < v < u1)})
    zs = sorted({z0, z1, *(v for o in openings for v in o['z']), *(v for v in (*cuts[1], *(w for w in inner if w is not None)) if z0 < v < z1)})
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
                bed_joints(clay, face, ua, ub, za, zb, proud)
                head_joints(clay, face, ua, ub, za, zb, proud)
            if zi0 - 1e-9 <= za and zb <= zi1 + 1e-9 and iu0 - 1e-9 <= ua and ub <= iu1 + 1e-9:
                face.quad(clay, 'interior', ua, ub, -thick, za, zb, sign=-1)
    for o in openings:
        reveal(clay, face, o, us, zs, material, thick)


def reveal(clay, face, o, us, zs, material, thick):
    (a, b), (c, d) = o['u'], o['z']
    role, proud = material((a + b) / 2, d + .01)
    role = role or 'stucco'
    floor = 'concrete' if o['kind'] in ('door', 'entry') else role
    for za, zb in pairwise(zs):
        if c - 1e-9 <= za and zb <= d + 1e-9:
            face.side(clay, role, a, -thick, proud, za, zb, 1)
            face.side(clay, role, b, -thick, proud, za, zb, -1)
    for ua, ub in pairwise(us):
        if a - 1e-9 <= ua and ub <= b + 1e-9:
            face.flat(clay, role, ua, ub, -thick, proud, d, -1)
            face.flat(clay, floor, ua, ub, -thick, proud, c, 1)


def courses(clay, face, role, ua, ub, za, zb, n, start, pitch, height):
    """A strip `height` tall every `pitch` from `start`, clipped to this cell, so a course
    that crosses a cell edge continues on the next cell rather than vanishing."""
    k = math.floor((za - start) / pitch)
    while True:
        z = round(start + k * pitch, 6)
        if z >= zb - 1e-6:
            break
        lo, hi = max(z, za), min(z + height, zb)
        if hi - lo > 1e-4 and z > start - 1e-9:
            face.quad(clay, role, ua, ub, n, lo, hi)
        k += 1


def bed_joints(clay, face, ua, ub, za, zb, proud):
    """A mortar bed joint at the top of each brick course, standing 3 mm proud."""
    courses(clay, face, 'mortar', ua, ub, za, zb, proud + .003, COURSE, COURSE, .010)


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


# ---- frames, glass and doors ---------------------------------------------------
def frame(clay, face, o, inset=.06, width=.05, depth=.07, glass=True):
    """An aluminium frame set back in the reveal, with its mullions and glass."""
    (a, b), (c, d) = o['u'], o['z']
    a, b, c, d = a + .0005, b - .0005, c + .0005, d - .0005
    n1, n0 = -inset, -inset - depth
    face.box(clay, 'frame', a, a + width, n0, n1, c, d)
    face.box(clay, 'frame', b - width, b, n0, n1, c, d)
    face.box(clay, 'frame', a + width, b - width, n0, n1, c, c + width)
    face.box(clay, 'frame', a + width, b - width, n0, n1, d - width, d)
    for m in o.get('mullions', ()):
        face.box(clay, 'frame', m - .03, m + .03, n0 - .01, n1 + .01, c + width, d - width)
    if glass:
        face.quad(clay, 'glass', a + width, b - width, (n0 + n1) / 2, c + width, d - width)


def sill(clay, face, o, role='frame', proud=.05, height=.03):
    (a, b), (c, _) = o['u'], o['z']
    face.box(clay, role, a - .03, b + .03, -.08, proud, c - height, c + .005)


def entry(clay, face, o):
    """The front entrance: a glazed sidelight each side of a white panel door, in one
    frame, with a threshold at the landing."""
    (a, b), (c, d) = o['u'], o['z']
    l0, l1 = o['leaf']
    frame(clay, face, o, glass=False)
    n = -.06 - .035
    face.quad(clay, 'glass', a + .053, l0 - .03, n, c + .053, d - .053)
    face.quad(clay, 'glass', l1 + .03, b - .053, n, c + .053, d - .053)
    leaf_top = c + 2.03
    face.box(clay, 'door', l0 + .03, l1 - .03, n - .02, n + .02, c + .005, leaf_top)
    face.box(clay, 'frame', l0 + .03, l1 - .03, n - .02, n + .025, leaf_top, leaf_top + .05)     # head of the door within the frame
    face.box(clay, 'glass', l0 + .03, l1 - .03, n - .005, n + .005, leaf_top + .05, d - .053)    # transom light over the leaf
    for z0, z1 in ((c + .25, c + .95), (c + 1.10, c + 1.85)):                                    # two raised panels
        for u0, u1 in ((l0 + .12, (l0 + l1) / 2 - .05), ((l0 + l1) / 2 + .05, l1 - .12)):
            face.box(clay, 'door', u0, u1, n + .02, n + .035, z0, z1)
    face.box(clay, 'fixture', l1 - .14, l1 - .10, n + .02, n + .08, c + .95, c + 1.10)           # handle
    face.box(clay, 'concrete', a - .03, b + .03, -.30, .02, c - .02, c + .005)                   # threshold


def glass_door(clay, face, o):
    """A frame with a glass door leaf in it, a pull handle and a threshold."""
    (a, b), (c, d) = o['u'], o['z']
    frame(clay, face, o)
    n = -.06 - .035
    for u0, u1 in ((a + .053, a + .12), (b - .12, b - .053)):
        face.box(clay, 'frame', u0, u1, n - .02, n + .02, c + .06, d - .06)
    face.box(clay, 'frame', a + .12, b - .12, n - .02, n + .02, c + .053, c + .18)
    face.box(clay, 'frame', a + .12, b - .12, n - .02, n + .02, d - .13, d - .053)
    pull = b - .0865                                    # on the leaf's stile, standing off it
    face.box(clay, 'fixture', pull - .015, pull + .015, n + .02, n + .07, c + .85, c + 1.25)
    face.box(clay, 'concrete', a - .03, b + .03, -.30, .02, c - .02, c + .005)


# ---- walls -----------------------------------------------------------------------
def side_material(set_back):
    """Stucco over an exposed concrete foundation; no wall below the overhang at the front."""
    def material(u, z):
        if set_back(u) and z < SOFFIT:
            return None, 0.0
        if z < FOUNDATION:
            return 'concrete', 0.0
        return 'stucco', 0.0
    return material


def front_material(u, z):
    """Brick below the soffit line; above it stucco east of the bay, nothing in front of
    the bay, which has its own face."""
    if z < SOFFIT:
        return 'brick', 0.0
    return (None, 0.0) if u < BAY else ('stucco', 0.0)


def walls(clay):
    ground, upper = OPENINGS['front_ground'], OPENINGS['front_upper']
    skin(clay, FRONT_G, 0.0, WIDTH, 0.0, PLATE, ground + upper, front_material, cuts=((BAY,), (SOFFIT,)), inner=(FLOOR1, PLATE),
         inner_u=(WALL, WIDTH - WALL))
    for o in ground:
        if o['kind'] == 'entry':
            entry(clay, FRONT_G, o)
        else:
            frame(clay, FRONT_G, o)
            brick_sill(clay, o)
    for o in upper:
        frame(clay, FRONT_G, o)
        if o['kind'] == 'window':
            sill(clay, FRONT_G, o)
    bay = OPENINGS['bay']
    skin(clay, FRONT_U, 0.0, BAY, SOFFIT, PLATE, bay, lambda u, z: ('stucco', 0.0), inner=(FLOOR2, PLATE), inner_u=(WALL, BAY))
    for o in bay:
        frame(clay, FRONT_U, o)
        sill(clay, FRONT_U, o)
    # the bay's east end, a 0.3 m return from the balcony deck up to the rake soffit, and its underside
    clay.quad('stucco', (BAY, -C, DECK), (BAY, 0.0, DECK), (BAY, 0.0, roof_under(BAY)), (BAY, -C, roof_under(BAY)), facing=(1, 0, 0))
    clay.quad('stucco', (0.0, -C, SOFFIT), (0.0, 0.0, SOFFIT), (BAY, 0.0, SOFFIT), (BAY, -C, SOFFIT), facing=(0, 0, -1))
    east = OPENINGS['east']
    skin(clay, EAST, 0.0, DEPTH, 0.0, PLATE, east, side_material(lambda u: False), cuts=((), (FOUNDATION, SOFFIT)),
         inner=(FLOOR1, PLATE), inner_u=(WALL, DEPTH - WALL))
    west = OPENINGS['west']
    skin(clay, WEST, 0.0, DEPTH + C, 0.0, PLATE, west, side_material(lambda u: u > DEPTH), cuts=((DEPTH,), (FOUNDATION, SOFFIT)),
         inner=(FLOOR1, PLATE), inner_u=(WALL, DEPTH - WALL))
    back = OPENINGS['back']
    skin(clay, BACK, 0.0, WIDTH, 0.0, PLATE, back, side_material(lambda u: False), cuts=((), (FOUNDATION, SOFFIT)),
         inner=(FLOOR1, PLATE), inner_u=(WALL, WIDTH - WALL))
    for face, items in ((EAST, east), (WEST, west), (BACK, back)):
        for o in items:
            if o['kind'] == 'door':
                glass_door(clay, face, o)
            else:
                frame(clay, face, o)
                sill(clay, face, o)
    gables(clay)
    fixtures(clay)


def brick_sill(clay, o):
    """A rowlock brick sill under each front window, standing 40 mm proud."""
    (a, b), (c, _) = o['u'], o['z']
    FRONT_G.box(clay, 'brick', a - .06, b + .06, -.06, .04, c - .11, c)


def roof_top(x):
    """Height of the roof surface over a plan point: two planes rising from the side eaves."""
    return EAVE_TOP + (WIDTH / 2 + OVERHANG - abs(x - WIDTH / 2)) * PITCH


def roof_under(x):
    return roof_top(x) - ROOF_T


def gables(clay):
    """The front and back gable walls, from the wall plate up to the roof deck's underside:
    at the front the bay's part and the part on the brick plane, at the back one wall."""
    m = WIDTH / 2
    clay.polygon('stucco', [(0.0, -C, PLATE), (BAY, -C, PLATE), (BAY, -C, roof_under(BAY)), (0.0, -C, roof_under(0.0))], facing=(0, -1, 0))
    clay.polygon('stucco', [(BAY, 0.0, PLATE), (WIDTH, 0.0, PLATE), (WIDTH, 0.0, roof_under(WIDTH)), (m, 0.0, roof_under(m)), (BAY, 0.0, roof_under(BAY))],
                 facing=(0, -1, 0))
    ring = [(0.0, DEPTH, PLATE), (WIDTH, DEPTH, PLATE), (WIDTH, DEPTH, roof_under(WIDTH)), (m, DEPTH, roof_under(m)), (0.0, DEPTH, roof_under(0.0))]
    clay.polygon('stucco', ring[::-1], facing=(0, 1, 0))


def fixtures(clay):
    """Coach lamps beside the front door and at the side door, and a mailbox."""
    for u in (4.08, 6.85):
        FRONT_G.box(clay, 'fixture', u - .08, u + .08, 0.0, .14, 2.42, 2.72)
        FRONT_G.box(clay, 'stucco', u - .05, u + .05, .141, .145, 2.47, 2.66)
    FRONT_G.box(clay, 'fixture', 6.85, 7.15, 0.0, .08, 1.75, 2.00)
    EAST.box(clay, 'fixture', 7.35 - .08, 7.35 + .08, 0.0, .14, 2.25, 2.55)


# ---- balcony, landings, stairs and walks ----------------------------------------
def picket_rail(clay, a, b, z0, z1, posts=1.9, height=LOW_RAIL):
    """An aluminium picket rail from plan point a to b: posts, a top rail, a bottom rail
    and pickets 0.12 m apart. z0 and z1 give the deck height at each end, so a rail on a
    stair follows the nosings."""
    length = math.dist(a[:2], b[:2])
    ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length

    def at(s):
        return a[0] + ux * s, a[1] + uy * s, z0 + (z1 - z0) * s / length

    count = max(1, math.ceil(length / posts))
    for k in range(count + 1):
        x, y, z = at(length * k / count)
        clay.box('rail', x - .025, x + .025, y - .025, y + .025, z, z + height)
    top = [(*at(0)[:2], z0 + height), (*at(length)[:2], z1 + height)]
    along_box(clay, 'rail', top[0], top[1], .06, .05, 0.0)
    along_box(clay, 'rail', (top[0][0], top[0][1], z0 + .10), (top[1][0], top[1][1], z1 + .10), .03, 0.0, .03)
    n = int(length / .12)
    for k in range(1, n):
        x, y, z = at(length * k / n)
        clay.box('rail', x - .009, x + .009, y - .009, y + .009, z + .13, z + height - .05)


def balcony(clay):
    """The balcony slab on the brick plane, from the bay's east end to the east corner. Its
    west end shows only where it stands beyond the bay."""
    x0, x1, depth = BALCONY
    y0, y1 = -depth, 0.0
    clay.quad('deck', (x0, y0, DECK), (x1, y0, DECK), (x1, y1, DECK), (x0, y1, DECK), facing=(0, 0, 1))
    clay.quad('stucco', (x0, y0, SOFFIT), (x0, y1, SOFFIT), (x1, y1, SOFFIT), (x1, y0, SOFFIT), facing=(0, 0, -1))
    clay.quad('stucco', (x0, y0, SOFFIT), (x1, y0, SOFFIT), (x1, y0, DECK), (x0, y0, DECK), facing=(0, -1, 0))
    clay.quad('stucco', (x0, y0, SOFFIT), (x0, y0, DECK), (x0, -C, DECK), (x0, -C, SOFFIT), facing=(-1, 0, 0))
    clay.quad('stucco', (x1, y0, SOFFIT), (x1, y1, SOFFIT), (x1, y1, DECK), (x1, y0, DECK), facing=(1, 0, 0))
    e = .05
    corners = [(x0 + e, -C - .01), (x0 + e, y0 + e), (x1 - e, y0 + e), (x1 - e, y1 - .01)]
    for a, b in pairwise(corners):
        picket_rail(clay, (*a, DECK), (*b, DECK), DECK, DECK, height=RAIL)


def stair(clay, x0, x1, y0, y1, along, landing_top):
    """Steps descending from a landing: `along` is +x, -x, +y or -y, the way down."""
    for k in range(1, STEPS + 1):
        top = landing_top - k * RISE
        if along == '+x':
            clay.box('concrete', x1 + (k - 1) * TREAD, x1 + k * TREAD, y0, y1, 0.0, top)
        elif along == '+y':
            clay.box('concrete', x0, x1, y1 + (k - 1) * TREAD, y1 + k * TREAD, 0.0, top)
        elif along == '-y':
            clay.box('concrete', x0, x1, y0 - k * TREAD, y0 - (k - 1) * TREAD, 0.0, top)


def landings(clay):
    top = FLOOR1 - .02
    # front: landing in front of the door, steps east along the brick, the walk to the street
    lx0, lx1, ld = LANDING
    clay.box('concrete', lx0, lx1, -ld, 0.0, 0.0, top)
    stair(clay, lx0, lx1, -ld, 0.0, '+x', top)
    foot = lx1 + STEPS * TREAD
    e = .04
    picket_rail(clay, (lx0 + e, -.02, top), (lx0 + e, -ld + e, top), top, top)
    picket_rail(clay, (lx0 + e, -ld + e, top), (lx1, -ld + e, top), top, top)
    picket_rail(clay, (lx1, -ld + e, top), (foot - TREAD / 2, -ld + e, RISE), top, RISE)
    clay.box('walk', foot, foot + WALK, WALK_END, 0.0, 0.0, .02)
    # east: landing at the side door, steps toward the front along the wall, the walk on to the front
    y0, y1, w = SIDE
    clay.box('concrete', WIDTH, WIDTH + w, y0, y1, 0.0, top)
    stair(clay, WIDTH, WIDTH + w, y0, y1, '-y', top)
    foot = y0 - STEPS * TREAD
    picket_rail(clay, (WIDTH + .02, y1 - e, top), (WIDTH + w - e, y1 - e, top), top, top)
    picket_rail(clay, (WIDTH + w - e, y1 - e, top), (WIDTH + w - e, y0, top), top, top)
    picket_rail(clay, (WIDTH + w - e, y0, top), (WIDTH + w - e, foot + TREAD / 2, RISE), top, RISE)
    clay.box('walk', WIDTH, WIDTH + w, WALK_END, foot, 0.0, .02)
    # back: landing at the back door and steps down into the yard
    bx0, bx1, bd = BACK_STEP
    clay.box('concrete', bx0, bx1, DEPTH, DEPTH + bd, 0.0, top)
    stair(clay, bx0, bx1, DEPTH, DEPTH + bd, '+y', top)
    picket_rail(clay, (bx0 + e, DEPTH + .02, top), (bx0 + e, DEPTH + bd, top), top, top)
    picket_rail(clay, (bx0 + e, DEPTH + bd, top), (bx0 + e, DEPTH + bd + STEPS * TREAD - TREAD / 2, RISE), top, RISE)
    picket_rail(clay, (bx1 - e, DEPTH + .02, top), (bx1 - e, DEPTH + bd, top), top, top)
    picket_rail(clay, (bx1 - e, DEPTH + bd, top), (bx1 - e, DEPTH + bd + STEPS * TREAD - TREAD / 2, RISE), top, RISE)


# ---- roof ------------------------------------------------------------------------
def along_box(clay, role, a, b, width, below, above):
    """A box whose long axis runs from a to b, `width` across, from `below` under the line
    to `above` over it, square to the line."""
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


Y_FRONT, Y_BACK = -C - OVERHANG, DEPTH + OVERHANG     # the rakes
X_WEST, X_EAST = -OVERHANG, WIDTH + OVERHANG          # the side eaves
RIDGE_Z = roof_top(WIDTH / 2)


def roof(clay):
    """A very shallow front gable: two planes from the side eaves to a ridge over the middle,
    eaves 0.6 m out on every side. Boxed soffits and a fascia with a gutter at the sides;
    at the front and back the rake shows the deck's underside on five outlookers."""
    mid = WIDTH / 2
    for xa, xb, s in ((X_WEST, mid, -1), (mid, X_EAST, 1)):
        clay.quad('roofing', (xa, Y_FRONT, roof_top(xa)), (xb, Y_FRONT, roof_top(xb)), (xb, Y_BACK, roof_top(xb)), (xa, Y_BACK, roof_top(xa)),
                  facing=(s * PITCH, 0, 1))
    along_box(clay, 'roofing', (mid, Y_FRONT, RIDGE_Z), (mid, Y_BACK, RIDGE_Z), .30, .02, .05)        # ridge cap
    shingles(clay)
    for x0, x1, s in ((X_WEST, 0.0, -1), (WIDTH, X_EAST, 1)):
        clay.quad('stucco', (x0, Y_FRONT, PLATE), (x0, Y_BACK, PLATE), (x1, Y_BACK, PLATE), (x1, Y_FRONT, PLATE), facing=(0, 0, -1))   # boxed soffit
        xe = x0 if s < 0 else x1
        xi = x1 if s < 0 else x0
        clay.quad('fascia', (xe, Y_FRONT, PLATE), (xe, Y_BACK, PLATE), (xe, Y_BACK, EAVE_TOP), (xe, Y_FRONT, EAVE_TOP), facing=(s, 0, 0))
        front_wall = -C if xi < BAY else 0.0
        for y in (Y_FRONT, Y_BACK):                                          # the box's inner side, above the rake soffit
            clay.quad('stucco', (xi, Y_FRONT if y == Y_FRONT else DEPTH, PLATE), (xi, front_wall if y == Y_FRONT else Y_BACK, PLATE),
                      (xi, front_wall if y == Y_FRONT else Y_BACK, roof_under(xi)), (xi, Y_FRONT if y == Y_FRONT else DEPTH, roof_under(xi)), facing=(-s, 0, 0))
        gutter(clay, xe, s)
    for y, s in ((Y_FRONT, -1), (Y_BACK, 1)):
        rake(clay, y, s)
    downpipes(clay)


def shingles(clay):
    """A dark line at the foot of each shingle course, 6 mm proud, parallel to the eave."""
    mid = WIDTH / 2
    run = mid - X_WEST
    count = int((run - .10) / SHINGLE)
    for k in range(1, count + 1):
        d = k * SHINGLE
        for s in (-1, 1):
            xa = X_WEST + d if s < 0 else X_EAST - d
            xb = xa + (.03 if s < 0 else -.03)
            za, zb = roof_top(xa) + .006, roof_top(xb) + .006
            lo, hi = sorted(((xa, za), (xb, zb)))
            clay.quad('shingle_line', (lo[0], Y_FRONT + .02, lo[1]), (hi[0], Y_FRONT + .02, hi[1]), (hi[0], Y_BACK - .02, hi[1]), (lo[0], Y_BACK - .02, lo[1]),
                      facing=(-s * PITCH, 0, 1))


def rake(clay, y, s):
    """The rake: fascia board, the deck's underside between the side boxes, and the
    outlookers that carry it out from the gable wall. At the front the wall is the bay
    west of BAY and the brick plane east of it."""

    def wall(x):
        return DEPTH if s > 0 else (-C if x < BAY else 0.0)
    mid = WIDTH / 2
    ring = [(X_WEST, y, PLATE), (0.0, y, PLATE), (0.0, y, roof_top(0.0) - RAKE_FASCIA), (mid, y, RIDGE_Z - RAKE_FASCIA),
            (WIDTH, y, roof_top(WIDTH) - RAKE_FASCIA), (WIDTH, y, PLATE), (X_EAST, y, PLATE), (X_EAST, y, EAVE_TOP), (mid, y, RIDGE_Z), (X_WEST, y, EAVE_TOP)]
    clay.polygon('fascia', ring if s < 0 else ring[::-1], facing=(0, s, 0))
    inner = y - s * .03
    for xa, xb in ((0.0, BAY), (BAY, mid), (mid, WIDTH)):    # the board's back face and lower edge, seen from under the rake
        clay.quad('fascia', (xa, inner, roof_top(xa) - RAKE_FASCIA), (xb, inner, roof_top(xb) - RAKE_FASCIA), (xb, inner, roof_under(xb)), (xa, inner, roof_under(xa)),
                  facing=(0, -s, 0))
        clay.quad('fascia', (xa, y, roof_top(xa) - RAKE_FASCIA), (xa, inner, roof_top(xa) - RAKE_FASCIA), (xb, inner, roof_top(xb) - RAKE_FASCIA),
                  (xb, y, roof_top(xb) - RAKE_FASCIA), facing=(0, 0, -1))
        w = wall((xa + xb) / 2)
        clay.quad('stucco', (xa, inner, roof_under(xa)), (xb, inner, roof_under(xb)), (xb, w, roof_under(xb)), (xa, w, roof_under(xa)), facing=(0, 0, -1))
    for x in (.10, WIDTH / 4, mid, 3 * WIDTH / 4, WIDTH - .10):
        top = max(roof_under(x - .05), roof_under(x + .05))
        y0, y1 = sorted((wall(x), inner))
        clay.box('fascia', x - .05, x + .05, y0, y1, top - .20, top)


def gutter(clay, xe, s):
    x0, x1 = sorted((xe, xe + s * .12))
    clay.box('gutter', x0, x1, Y_FRONT, Y_BACK, EAVE_TOP - .25, EAVE_TOP - .08)


def downpipes(clay):
    """A downpipe at each corner of the side walls, with a gooseneck under the soffit."""
    for wall, s in ((WIDTH, 1), (0.0, -1)):
        gx = (WIDTH + OVERHANG + .06) if s > 0 else (-OVERHANG - .06)
        for y in (.20, DEPTH - .20):
            x0, x1 = sorted((wall + s * .01, wall + s * .09))
            clay.box('gutter', x0, x1, y - .04, y + .04, .05, PLATE - .18)
            a, b = sorted((x0 if s > 0 else x1, gx + s * .04))
            clay.box('gutter', a, b, y - .04, y + .04, PLATE - .26, PLATE - .18)
            clay.box('gutter', gx - .04, gx + .04, y - .04, y + .04, PLATE - .18, EAVE_TOP - .25)


# ---- rooms -----------------------------------------------------------------------
STAIR = (5.40, 6.40, 3.60, 15, .26)     # inner stair: x from, x to, foot (y), risers, tread


def rooms(clay):
    """Floors, ceilings, the stair and partitions, so every opening has a room behind it.
    Nothing here comes nearer an outside face than the inner face of the wall."""
    i0, i1, j0, j1 = WALL, WIDTH - WALL, WALL, DEPTH - WALL
    f0 = j0 - C                                   # the upper storey reaches over the brick to here
    sx0, sx1, sy, risers, tread = STAIR
    top = sy + (risers - 1) * tread
    clay.quad('floor', (i0, j0, FLOOR1), (i1, j0, FLOOR1), (i1, j1, FLOOR1), (i0, j1, FLOOR1), facing=(0, 0, 1))
    # the first floor, ceiling below and floor above, as four pieces round the stair well
    pieces = [(i0, BAY, f0, sy), (BAY, i1, j0, sy), (i0, i1, top, j1), (i0, sx0, sy, top), (sx1, i1, sy, top)]
    for x0, x1, y0, y1 in pieces:
        if y0 < j0 - 1e-9:                         # over the bay only the floor reaches forward; the brick wall's top closes below it
            clay.quad('interior', (x0, j0, SOFFIT), (x0, y1, SOFFIT), (x1, y1, SOFFIT), (x1, j0, SOFFIT), facing=(0, 0, -1))
        else:
            clay.quad('interior', (x0, y0, SOFFIT), (x0, y1, SOFFIT), (x1, y1, SOFFIT), (x1, y0, SOFFIT), facing=(0, 0, -1))
        clay.quad('floor', (x0, y0, FLOOR2), (x1, y0, FLOOR2), (x1, y1, FLOOR2), (x0, y1, FLOOR2), facing=(0, 0, 1))
    for (ax, ay), (bx, by), facing in ((((sx0, sy), (sx1, sy), (0, 1, 0))), (((sx1, top), (sx0, top), (0, -1, 0))),
                                       (((sx0, top), (sx0, sy), (1, 0, 0))), (((sx1, sy), (sx1, top), (-1, 0, 0)))):
        clay.quad('interior', (ax, ay, SOFFIT), (bx, by, SOFFIT), (bx, by, FLOOR2), (ax, ay, FLOOR2), facing=facing)
    rise = (FLOOR2 - FLOOR1) / risers
    for k in range(risers - 1):
        clay.box('interior', sx0 + .02, sx1 - .02, sy + k * tread, sy + (k + 1) * tread, FLOOR1, FLOOR1 + rise * (k + 1))
    clay.box('interior', sx0 - .10, sx0, sy, top, FLOOR2, FLOOR2 + 1.0)            # guard round the well
    clay.box('interior', sx0 - .10, sx1 + .10, sy - .10, sy, FLOOR2, FLOOR2 + 1.0)
    clay.box('interior', sx1, sx1 + .10, sy, top, FLOOR2, FLOOR2 + 1.0)
    clay.polygon('interior', [(x, y, PLATE) for x, y in ((i0, f0), (i0, j1), (i1, j1), (i1, j0), (BAY, j0), (BAY, f0))], facing=(0, 0, -1))
    o = .02                                        # partitions run 20 mm into the walls they meet
    # ground floor: living room at the front, kitchen and bedrooms behind
    clay.box('interior', i0 - o, sx0 - .10, 6.40, 6.50, FLOOR1, SOFFIT)
    clay.box('interior', sx1 + .10, i1 + o, 6.40, 6.50, FLOOR1, SOFFIT)
    # upper floor: living room across the front, bedrooms behind
    clay.box('interior', i0 - o, sx0 - .10, 6.20, 6.30, FLOOR2, PLATE)            # clear of every side window
    clay.box('interior', sx1 + .10, i1 + o, 6.20, 6.30, FLOOR2, PLATE)
    clay.box('interior', 4.80, 4.90, 6.30, j1 + o, FLOOR2, PLATE)                 # clear of both back windows
    clay.box('interior', 7.10, 7.20, 6.30, j1 + o, FLOOR2, PLATE)


def build():
    clay = Clay()
    walls(clay)
    balcony(clay)
    landings(clay)
    roof(clay)
    rooms(clay)
    return clay


# ---- records -------------------------------------------------------------------------------
def source_lock_for(role):
    """Path, size and SHA-256 of one locked reference. An unhydrated Git LFS pointer
    already states both, so the lock is the same with or without the image bytes."""
    path = ROOT / SOURCE_DIR / SOURCES[role]
    data = path.read_bytes()
    lock = {'role': role, 'repo_path': f'{SOURCE_DIR}/{SOURCES[role]}', 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    if data.startswith(b'version https://git-lfs.github.com/spec/v1'):
        fields = dict(line.split(' ', 1) for line in data.decode('ascii').splitlines() if ' ' in line)
        lock.update(bytes=int(fields['size']), sha256=fields['oid'].removeprefix('sha256:'))
    return lock


def source_lock():
    return [source_lock_for(role) for role in SOURCES]


CAMERAS = ('front', 'front_corner', 'aerial', 'top', 'left_side', 'right_side', 'rear', 'rear_side', 'facade_close', 'architecture_close',
           'glass_close', 'entrance_contact', 'side_entrance', 'roof_contact', 'soffit_contact', 'balcony_contact', 'match_front', 'match_oblique', 'match_top')


def entrances():
    """Every door, measured from the model's own numbers (authoring frame)."""
    front = OPENINGS['front_ground'][1]
    side = OPENINGS['east'][3]
    back = OPENINGS['back'][3]
    l0, l1 = front['leaf']
    common = {'threshold_top_m': round(FLOOR1 + .005, 3), 'outer_step_foot_m': 0.0, 'rise_m': round(FLOOR1 + .005, 3)}
    return [
        {'kind': 'front door', 'facade': 'street', 'centre_xy_m': [round((l0 + l1) / 2, 3), 0.0], 'route_direction': [0, -1],
         'clear_width_m': round(l1 - l0 - .10, 3), 'door_height_m': 2.03, **common,
         'note': 'a landing 1.3 m deep at the door, then four steps east along the brick to the front walk: five risers of 0.16 m'},
        {'kind': 'side door', 'facade': 'east (side street)', 'centre_xy_m': [WIDTH, round((side['u'][0] + side['u'][1]) / 2, 3)], 'route_direction': [1, 0],
         'clear_width_m': round(side['u'][1] - side['u'][0] - .24, 3), 'door_height_m': round(side['z'][1] - FLOOR1 - .06, 2), **common,
         'note': 'a landing at the door, then four steps toward the front along the wall, onto the side walk to the street'},
        {'kind': 'back door', 'facade': 'back', 'centre_xy_m': [round(WIDTH - (back['u'][0] + back['u'][1]) / 2, 3), DEPTH], 'route_direction': [0, 1],
         'clear_width_m': round(back['u'][1] - back['u'][0] - .24, 3), 'door_height_m': round(back['z'][1] - FLOOR1 - .06, 2), **common,
         'note': 'inferred: a landing and four steps down into the yard'},
    ]


def prework(candidate):
    """The measured contract this candidate is built to."""
    return {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'variant_index': INDEX, 'state': 'prework', 'keeper_claimed': False,
        'runtime_seed_allowed': False, 'sources': source_lock(),
        'gate_a': {'front_oblique_top_coherent': True,
                   'note': 'The street view, oblique and roof view show one building: the same corner lot, brick ground floor, balcony, front stair, side door and shallow front gable.'},
        'measurement_contract': {
            'dimensions_m': {'width': WIDTH, 'depth': DEPTH, 'bay_forward': CANTILEVER, 'bay_to_x': BAY, 'ground_floor': FLOOR1, 'brick_top': SOFFIT, 'upper_floor': FLOOR2,
                             'wall_plate': PLATE, 'eave_top': EAVE_TOP, 'ridge': round(RIDGE_Z, 3), 'overhang': OVERHANG, 'pitch': '2.2 in 12',
                             'balcony': {'from_x': BALCONY[0], 'to_x': BALCONY[1], 'depth': BALCONY[2], 'deck': DECK}},
            'storeys': 2, 'storey_policy': 'fixed_authored_assembly', 'dwellings': 1,
            'scale_basis': ('No image carries a scale. One pinhole camera per image was fitted by least squares to 14 points in the street view and 11 in '
                            'the oblique, sharing one set of house dimensions, with the front door frame taken as 2.1 m tall (RMS 9.3 px and 14.6 px). '
                            'The fit fixes the width to depth ratio well and the overall size only loosely; the size whose storey heights come out '
                            'as ordinary (2.4 m clear on each floor) is the one built. See camera_note in cameras.json.'),
            'source_measurements': {
                'front': [
                    'Street view from across the street, east of the house, at eye level: the street front recedes to the left and the east side to the right.',
                    'Ground floor in brick from grade to about 3.2 m: a three-pane window, a white panel door between glazed sidelights under coach lamps, and a wide three-pane window, each with a rowlock sill.',
                    'Concrete landing at the door, about 0.8 m up, with a picket guard; four steps run down east along the brick.',
                    'Upper storey in smooth cream stucco. Its west bay, with a three-light window (narrow, wide, narrow), stands a little in front of the brick with a return at its east end; east of it the wall stands on the brick plane, with a single window and three-panel sliding doors behind a shallow balcony with a picket rail on a white slab.',
                    'Very shallow front gable with wide eaves and five exposed outlookers under the rake; tan fascia; dark shingles.',
                    'East side: stucco over an exposed concrete foundation about 0.9 m high, two upper windows, one lower window, a glazed side door toward the back with a lamp, a landing and steps with a picket rail; downpipes at the front and back corners.'],
                'oblique': [
                    'High view from the south-east over the corner.',
                    'The west bay of the upper storey projects, with a lit return face at its east end; the balcony runs from that return to the east corner, about 1 m deep in front of the set-back wall, and its east end rail meets the wall.',
                    'The front stair runs east along the brick from the landing; the walk runs from its foot to the street.',
                    'The roof is one shallow gable from front to back, with the ridge over the middle and wide eaves on the sides.',
                    'A concrete walk runs along the east side from the street to the foot of the side door steps, which run down toward the front.'],
                'top': [
                    'Steep view from above, street at the bottom, side street on the right. The ridge runs front to back over the middle of the roof.',
                    'The balcony and the front stair show in front of the front rake: the view is tilted toward the street, so lower parts appear further south than they are.'],
            },
            'source_conflicts': [
                'Proportion. The roof view dissents: on its own it fits a house about 10.2 m deep, wider than deep (independent review of v006). The street view, scaled by the front door, fits best at about 12.35 m and the oblique agrees; built 11.5 by 12.5 m from those two views.',
                'Size. The catalogue suggests 10 by 12 m and allows up to 13 by 15 m. The fit with ordinary storey heights gives 11.5 by 12.5 m, inside the allowed range; a 10 m wide fit makes the upper storey 2.2 m tall.',
                'Side stair direction. In the street view the side rail seems to fall toward the back, but the treads stand in front of the door; the oblique shows the treads running down toward the front, where the side walk meets them. Built toward the front.',
                'Balcony depth. A direct fit of the balcony corners on a flat upper front gave about 0.2 m. The independent review of v004 found the cause: only the west bay projects, and the balcony stands in front of a wall on the brick plane, its west end meeting the bay. The east end rail in the oblique measures about 1 m. Built 0.95 m in front of the set-back wall.',
                'Roof pitch. The fitted cameras were first read as 3 in 12; the independent review of v004 traced the rake in the street view at about 2.2 in 12 with the eaves and upper openings about 0.2 m higher. Built 2.2 in 12 with the upper datums raised 0.2 m.'],
            'hidden_assumptions': [
                'The back and west faces are not shown. The back has two upper windows, a lower window and a glazed back door with a landing and steps; the west face has two windows on each storey. Inferred.',
                'Brick is on the street front only, as both views show; the sides and back are stucco over the concrete foundation.',
                'Interiors are schematic: a stair from the ground floor to the upper floor, ground-floor rooms behind the brick, and upstairs a living room across the front with bedrooms behind.',
                'Downpipes stand at all four corners of the side walls; the street view shows the two on the east side.',
                'People, cars, planting, fences, the lawn, the street and the neighbours belong to the site and are not in the model; only the concrete walks are.'],
        },
        'roof_contract': {'form': 'front gable at 2.2 in 12, ridge front to back over the middle, eaves 0.6 m out on every side',
                          'weathering': 'one closed roof; boxed soffits with a fascia and gutter at the side eaves; the rakes show the deck underside on five outlookers; downpipes at the corners'},
        'material_contract': {'profile': 'texture-free source-palette architectural clay', 'generic_texture_fallback': False,
                              'roles': {role: settings['colour'] for role, settings in PALETTE.items()},
                              'note': 'mortar bed and head joints on the brick and shingle course lines on the roof are thin geometry strips; stucco texture is left out'},
        'identity_contract': ['two-storey box on grade with a very shallow front gable and wide eaves', 'brick ground floor on the street front, cream stucco above and on the sides',
                              'west bay of the upper storey standing slightly forward of the brick, with a three-light window', 'shallow balcony with a picket rail in front of sliding doors, from the bay to the east corner',
                              'raised entry: landing and steps running along the brick, front door offset from the middle with sidelights',
                              'exposed outlookers under the front rake', 'side door with its own landing and steps on the side-street face'],
        'programme_contract': {'dwellings': 1, 'street_doors': 1, 'side_doors': 1, 'back_doors': 1},
        'contact_contract': {'base_datum_m': 0.0, 'lowest_geometry_m': 0.0, 'threshold_rise_m': FLOOR1 + .005,
                             'ground': 'concrete walks 20 mm high to the front and along the east side, concrete landings and steps; nothing below grade'},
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
    doors = entrances()
    report = {
        'candidate': candidate, 'title': TITLE, 'method': METHOD, 'representation_kind': 'architectural_clay',
        'archetype_id': ARCHETYPE, 'variant_id': VARIANT, 'state': 'build_valid', 'keeper_claimed': False, 'runtime_seed_allowed': False,
        'sources': source_lock(),
        'model': {'file': model.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                  'meshes': len(counts), 'materials': len(counts), 'textures': 0, 'images': 0,
                  'triangles': sum(counts.values()), 'triangles_by_role': counts},
        'native_dimensions_m': {'width': round(hi[0] - lo[0], 4), 'depth': round(hi[1] - lo[1], 4), 'height': round(hi[2] - lo[2], 4)},
        'authoring_bounds_m': {'min': [round(v, 4) for v in lo], 'max': [round(v, 4) for v in hi]},
        'storeys': 2, 'dwellings': 1,
        'entrances': {'street doors': 1, 'side doors': 1, 'back doors': 1, 'doors': doors},
    }
    (out / 'build-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    (out / 'prework-manifest.json').write_text(json.dumps(prework(candidate), indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'candidate': candidate, 'native_dimensions_m': report['native_dimensions_m'], 'triangles': report['model']['triangles'],
                      'bytes': len(data), 'sha256': report['model']['sha256']}))


if __name__ == '__main__':
    main()
