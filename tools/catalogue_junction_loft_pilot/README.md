# Junction loft pilot: Classic Red-Brick Factory Conversion

An RLASM 6.1 architectural-clay model of `junction_converted_industrial_loft` /
`classic_red_brick_factory` (variant 0, "Classic Red-Brick Factory Conversion"), generated in
pure Python from measured constants. It is a local pilot: not in the catalogue, not
runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a three-storey red-brick factory on a corner, 36 m along the street and 28.5 m along
  the side street, in load-bearing brick 0.45 m thick on a stone plinth.
  - Floors at 0.15, 5.20 and 9.60 m; the top-floor ceiling at 13.35 m under a 0.6 m roof
    build-up; the roof at 13.95 m behind a parapet to 14.65 m.
  - The pilasters rise through the frieze to the stone coping. Between them, corbel tables
    of three stepped courses in the wall brick run under a plain parapet band on the street
    and the side street; a continuous table runs along the back. The coping overhangs the
    piers and the outermost course.
  - A stone base course 0.3 m high returns round every pier; the corner pier is an L outside
    the walls.
  - Brick has mortar bed joints everywhere, head joints on the ground floor of both street
    faces, and the pilasters carry their own bed joints.
- **Street front:** six bays between brick pilasters.
  - On the ground floor, segmental arches with rowlock rings of darker brick, closed through
    the wall; steel windows of small lites under four of them, and entrances under the second
    and fifth.
  - Each entrance is a pair of glazed steel leaves, 2.4 m high, with their own stiles, top
    rails, solid kick panels and glazing bars, between fixed lights that stand on the same
    kick panels and carry their bars at the same heights; a transom bar over the leaves and
    a fanlight above, and a stone threshold.
  - On both upper floors, one large steel window per bay, with a heavy central mullion,
    muntins making lites about 0.55 by 0.5 m, a soldier-course lintel and a stone sill.
- **Side street:** seven narrower bays, one window per floor, flat heads on the ground floor,
  and pairs of glazed steel leaves with kick panels under a transom light in the third and
  sixth bays.
- **Back and west:** the back is inferred, with a window per bay and a roll-up loading door; the
  west face is a blank party wall, as a lower building stands against it in the oblique.
- **Roof:**
  - a light grey addition toward the back, 1.2 m from the west wall, with a glazed south
    wall and a raised floor;
  - a heavy-timber pergola in front of it, reaching to 0.75 m from the west wall, with five
    posts and knee braces, a beam, a ledger on the addition below its roof slab, and rafters
    0.10 by 0.30 m about 1.2 m apart, over a timber deck with a solid timber guard;
  - a grey mechanical enclosure east of both, with louvres on its west and south faces and
    panel joints, and two condensing units.
- **Inside:** three open loft floors with a timber frame of posts and beams, seen through the
  windows.
- **Size:** with 2 m of paving along the street and side street the model is 38.1 m by 30.7 m
  by 17.8 m, with about 82,500 triangles in 16 clay roles, 4.6 MB, and no textures.

## Sources and conflicts

| Role | File | Use |
|---|---|---|
| Street view | `variant_0.png` | Bays, arches, windows, heights (fitted camera) |
| Oblique | `variant_0_angle_60.jpg` | Depth and parapet height (fitted camera), the side street, the roof |
| Roof | `variant_0_angle_90.jpg` | The addition, pergola and enclosure in plan |

The three images show one building, so Gate A passes. Scale and conflicts:

1. **Scale.** The catalogue gives 36 by 28 m and 4.5 m storeys. With the frontage held at 36 m,
   a camera fitted to five corners in the oblique gives a depth of 28.7 m and a parapet top of
   14.75 m. The street camera, fitted to the six pilasters, then gives the sills, heads and
   arches. Built 36 by 28.5 m.
2. **The pergola and enclosure in the street view.** The street view shows the pergola's
   trusses just behind the parapet and the enclosure over the corner. The oblique and roof view
   put the pergola 9.7 m back from the front, where the street camera cannot see it. The
   oblique and roof view govern.
3. **The side-street bays.** Built seven, counted from columns in the oblique. The independent
   review of v003 counted six wider windows there; the street view is too foreshortened to
   settle it. Left open.
4. **Rooftop position.** v003 stood the addition and pergola about 2 m too far east against the
   roof view; v004 moves their west ends and keeps their east ends.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 18 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 76 deterministic delivery checks; writes `delivery-verification.json` |
| `test_junction_loft.py` | Generator tests: byte-for-byte rebuild, container, openings, joints, arches, piers, corbels and bases, rooftop, pergola, door leaves, and nothing standing inside the walls or in the parapet |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_junction_loft_pilot/build.py --output artifacts/jl/v004 --version 4
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_junction_loft_pilot/render.cjs artifacts/jl/v004/junction-red-brick-loft-clay-v004.glb artifacts/jl/v004/renders
python3 tools/catalogue_junction_loft_pilot/boards.py artifacts/jl/v004
python3 tools/catalogue_junction_loft_pilot/verify.py artifacts/jl/v004
python3 -m pytest tools/catalogue_junction_loft_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/jl/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/junction-converted-industrial-loft/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: v003 refused with two P1s (an interior plane in the
  west parapet's inner face, and door frames laid over the window grid) and eight P2s
  (`evidence/independent-review-v003.json`). v004 passes: no P0, no P1 and seven P2s
  (`evidence/independent-review-v004.json`). Three P2s carry over: seven side-street bays
  against about six in the oblique, the brick bond and its moiré at overview distance, and
  the addition's thin walls and empty room. Four are new: the addition sits about 2 m north
  of the roof reference, the pergola braces are square-cut, the stone base skin is open at
  its top, and faint girder lines show through the roof in one aerial. The review approves
  the asset only, not runtime use or publication.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
