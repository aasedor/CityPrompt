# Vancouver Special pilot: Original 1970s

An RLASM 6.1 architectural-clay model of `vancouver_special` / `special_original_1970s`
(variant 0, "Original 1970s"), generated in pure Python from measured constants. It is a local
pilot: not in the catalogue, not runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a two-storey box on a corner lot, 11.5 m wide by 12.5 m deep at the brick.
  - The ground floor stands five risers (0.82 m) above grade, in brick on the street front
    from grade to 3.2 m, with mortar bed and head joints.
  - The cream stucco upper storey stands on the brick plane, except its west bay (to 4.4 m along
    the front), which stands 0.3 m forward with a closed underside and a return at its east end.
  - The sides and back are stucco over a concrete foundation exposed to 0.9 m.
- **Street front:**
  - ground floor: a three-pane window, the entrance (a white panel door between glazed
    sidelights, under two coach lamps, with a mailbox), and a wide three-pane window, each
    window on a rowlock brick sill;
  - a concrete landing 1.3 m deep at the door with a 0.92 m picket guard, four steps running
    east along the brick, and a walk to the street;
  - upper storey: a three-light window (narrow, wide, narrow) in the bay, then a single window
    and three-panel sliding doors onto a balcony 0.95 m deep that runs from the bay to the east
    corner, with a 1.07 m picket guard on a white slab.
- **East (side street) face:** two upper windows, a lower window, and a glazed side door with
  a lamp, a landing and four steps running toward the front onto a side walk to the street.
- **Back and west faces:** inferred. Windows on both storeys, and a glazed back door with a
  landing and steps into the yard.
- **Roof:** a very shallow front gable at 2.2 in 12, ridge at about 7.6 m over the middle, eaves
  0.6 m out on every side.
  - The side eaves have boxed soffits, a tan fascia and gutters, with downpipes at the four
    corners.
  - The front and back rakes show the deck's underside on five outlookers.
  - Dark shingles carry a course line every 0.14 m.
- **Inside:** floors, ceilings, partitions and a stair, so every window has a room behind it.
- **Size:** the complete model, with its landings, steps and walks, is 13.3 m by 17.4 m by
  7.6 m, with about 10,900 triangles in 17 clay roles, 0.6 MB, and no textures.

## Sources and conflicts

| Role | File | Use |
|---|---|---|
| Street view | `variant_0.png` | Openings, the entrance sequence, heights (fitted camera) |
| Oblique | `variant_0_angle_60.jpg` | Depth, the balcony, the stairs and walks (fitted camera) |
| Roof | `variant_0_angle_90.jpg` | The roof form and the ridge over the middle |

The three images show one building, so Gate A passes. Conflicts, settled as follows:

1. **Proportion.** The roof view dissents: on its own it fits a house about 10.2 m deep, wider
   than deep. The street view, scaled by the front door, fits best at about 12.35 m and the
   oblique agrees; built 12.5 m deep from those two views.
2. **Size.** The catalogue suggests 10 by 12 m (and allows up to 13 by 15 m). The fit holds
   the width to depth ratio closely but the overall size only loosely; at 10 m wide the upper
   storey comes out 2.2 m tall. Built 11.5 by 12.5 m, where both storeys have ordinary
   heights.
3. **Side steps.** In the street view the side rail seems to fall toward the back, but the
   treads stand in front of the door; the oblique shows them running down toward the front,
   where the side walk meets them. Built toward the front.
4. **Balcony depth.** A fit of the balcony's corners on a flat upper front suggested about
   0.2 m. The independent review of v004 found why: only the west bay stands forward, and the
   balcony stands in front of a wall on the brick plane. Its east end rail in the oblique
   measures about 1 m. Built 0.95 m.
5. **Roof pitch.** First read as 3 in 12; the v004 review traced the rake at about 2.2 in 12
   with the eaves and upper openings about 0.2 m higher. Built that way from v005.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 19 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 78 deterministic delivery checks; writes `delivery-verification.json` |
| `test_vancouver_special.py` | Generator tests: byte-for-byte rebuild, container, roof, cantilever and balcony, openings, stairs and guards, downpipes and doors |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_vancouver_special_pilot/build.py --output artifacts/vs/v006 --version 6
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_vancouver_special_pilot/render.cjs artifacts/vs/v006/vancouver-special-1970s-clay-v006.glb artifacts/vs/v006/renders
python3 tools/catalogue_vancouver_special_pilot/boards.py artifacts/vs/v006
python3 tools/catalogue_vancouver_special_pilot/verify.py artifacts/vs/v006
python3 -m pytest tools/catalogue_vancouver_special_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/vs/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/vancouver-special/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: v004 was refused with one P1 (`evidence/independent-review-v004.json`):
  the upper front was one flat plane, where only the west bay stands forward. v006 answers it
  and the P2 notes, and passed on 2026-12-02 with zero P0, zero P1 and two P2
  (`evidence/independent-review-v006.json`): faint far-range lines on the east stucco where
  hidden partitions show through in the renderer, and hidden coplanar inner faces.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
