# Junction loft pilot: Classic Red-Brick Factory Conversion

An RLASM 6.1 architectural-clay model of `junction_converted_industrial_loft` /
`classic_red_brick_factory` (variant 0, "Classic Red-Brick Factory Conversion"), generated in
pure Python from measured constants. It is a local pilot: not in the catalogue, not
runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a three-storey red-brick factory on a corner, 36 m along the street and 28.5 m along
  the side street, in load-bearing brick 0.45 m thick on a stone plinth.
  - Floors at 0.15, 5.20 and 9.60 m; the roof at 13.95 m behind a parapet to 14.65 m.
  - A corbelled brick frieze of three stepped courses runs under a stone coping on the
    street, the side street and the back.
  - Brick has mortar bed joints everywhere, head joints on the ground floor of both street
    faces, and the pilasters carry their own bed joints.
- **Street front:** six bays between brick pilasters.
  - On the ground floor, segmental arches with rowlock rings of darker brick, closed through
    the wall; steel windows of small lites under four of them, and glazed steel doors under
    the second and fifth.
  - On both upper floors, one large steel window per bay, with a heavy central mullion,
    muntins making lites about 0.55 by 0.5 m, a soldier-course lintel and a stone sill.
- **Side street:** seven narrower bays, one window per floor, flat heads on the ground floor,
  and glazed doors in the third and sixth bays.
- **Back and west:** the back is inferred, with a window per bay and a roll-up loading door; the
  west face is a blank party wall, as a lower building stands against it in the oblique.
- **Roof:**
  - a light grey addition toward the back, with a glazed south wall;
  - a heavy-timber pergola in front of it, with seven posts and knee braces, a beam and a ledger,
    and rafters 0.6 m apart, over a timber deck with a solid timber guard;
  - a grey mechanical enclosure with louvres east of both, and two condensing units.
- **Inside:** three open loft floors with a timber frame of posts and beams, seen through the
  windows.
- **Size:** with 2 m of paving along the street and side street the model is 38.1 m by 30.6 m
  by 17.8 m, with about 78,500 triangles in 16 clay roles, 4.4 MB, and no textures.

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
3. **The side-street bays** are counted in the oblique (seven); the street view is too
   foreshortened to count them.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 18 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 76 deterministic delivery checks; writes `delivery-verification.json` |
| `test_junction_loft.py` | Generator tests: byte-for-byte rebuild, container, openings, joints, arches, pilasters and corbels, rooftop and doors |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_junction_loft_pilot/build.py --output artifacts/jl/v003 --version 3
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_junction_loft_pilot/render.cjs artifacts/jl/v003/junction-red-brick-loft-clay-v003.glb artifacts/jl/v003/renders
python3 tools/catalogue_junction_loft_pilot/boards.py artifacts/jl/v003
python3 tools/catalogue_junction_loft_pilot/verify.py artifacts/jl/v003
python3 -m pytest tools/catalogue_junction_loft_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/jl/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/junction-converted-industrial-loft/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: pending.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
