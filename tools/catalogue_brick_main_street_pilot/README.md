# Brick main street pilot: Victorian Polychrome

An RLASM 6.1 architectural-clay model of `historical_brick_main_street` /
`historical_brick_victorian` (variant 0, "Victorian Polychrome"), generated in pure Python
from measured constants. It is a local pilot: not in the catalogue, not runtime-tested and
not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a two-storey Victorian commercial block, 15 m along the street and 18 m deep, in
  load-bearing brick 0.35 m thick on a bluestone base course.
  - The ground floor at 0.15 m, the upper floor at 4.85 m; a frieze from 8.00 to 8.55 m, a
    stepped cornice to 8.95 m, a brick parapet to 9.65 m and a stone coping at 9.80 m.
  - Red brick banded in cream three courses deep at the measured heights: about every 0.78 m
    below the shop cornice, irregular between 5.1 and 7.9 m on the front.
  - Mortar bed joints on every brick and cream face; head joints on the lane wall below the
    shop cornice.
- **Shopfront:** a green cast-iron and timber front for two shops between four pilasters, under
  a bracketed fascia and cornice.
  - Left shop: a display, a recessed entry under an arch of iron lacework with the door at its
    back, and a display.
  - Right shop: a lobby behind two lacework arches with a cast-iron column between them, the
    doors at its back, and a display.
  - Bulkheads below the glass, transoms above, and tiled entry floors.
- **Upper front:** six round-arched windows 1.0 m wide, in a pair, a single, a single and a
  pair, symmetrical about the middle pier.
  - Cream archivolts with keystones, sills and twisted colonnettes between the pairs.
  - Banded piers at the ends and the middle carry three pedestals with half-round finials above
    the parapet; the frieze runs unbroken over the piers, and the parapet has fourteen sunk panels.
- **Lane wall (west):** banded like the front, with three round-arched windows on the ground
  floor and two flat-headed windows above, from 9.7 m back; the chimney rises from it about
  7 m back, open at the top over a lined flue.
- **Back and east:** the back is inferred, with a door for each shop, two ground-floor windows
  and four upper windows. The east face is a blank party wall of plain brick.
- **Roof:** an L of hipped corrugated-iron ranges along the street and the lane, round a gravel
  deck in the back-east quarter.
  - The street and lane slopes rise at 28 degrees to ridges 3.1 m in; the slopes falling to the
    deck are flatter.
  - Ridge and hip flashings, a valley gutter, skylights facing the deck, a brick upstand, a
    hatch, a smoke hatch and vents on the deck.
- **Inside:** two shops with back rooms and two upper suites with front rooms, seen through the
  windows.
- **Size:** with 2.5 m of paving along the street the model is 15.4 m by 20.6 m by 11.35 m to
  the chimney top, with about 43,600 triangles in 18 clay roles, 2.2 MB, and no textures. The
  cornices return round the lane corner; on the east, everything stops at the party-wall line.

## Sources and conflicts

| Role | File | Use |
|---|---|---|
| Street view | `variant_0.png` | Front, shopfront, windows, bands, heights (fitted camera) |
| Oblique | `variant_0_angle_60.jpg` | Depth (fitted camera), lane windows, chimney, the roof |
| Roof | `variant_0_angle_90.jpg` | The roof in plan: hips, ridges, deck |

The three images show one building, so Gate A passes. Scale and conflicts:

1. **Scale.** No image carries a scale; the catalogue allows 6 to 15 m of frontage and 14 to
   25 m of depth. A camera pair fitted jointly to the street view and oblique, with the shop
   cornice held at 4.60 m, gives a frontage of 15.0 m and a depth of 18.2 m. Built 15 by 18 m.
2. **Roof.** The catalogue says a concealed flat roof; the oblique and roof view show hipped
   iron ranges in an L round a deck. The images govern.
3. **Frontage.** The catalogue suggests 10 m; the fit gives 15 m, the catalogue maximum, with six
   windows at ordinary widths.
4. **Lane windows.** The oblique puts the first pair near 9 m back; the street view shows plain
   wall to about 9.8 m. Built at 9.7 m, within the oblique fit's error toward the back.
5. **Chimney.** The three views place it between 5 and 10 m back. Built 6.65 to 7.85 m.
6. **Colour.** The street view is lit from the front right and the oblique from the lane, so
   their brick differs. Brick, cream and green were set by rendering the fitted views and
   comparing median colours; the brick sits between the two.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 18 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 80 deterministic delivery checks; writes `delivery-verification.json` |
| `test_brick_main_street.py` | Generator tests: byte-for-byte rebuild, container, openings, joints, round heads, window rhythm, bands, party wall, partition, roof, frieze, flue and doors |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_brick_main_street_pilot/build.py --output artifacts/bm/v006 --version 6
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_brick_main_street_pilot/render.cjs artifacts/bm/v006/brick-main-street-victorian-clay-v006.glb artifacts/bm/v006/renders
python3 tools/catalogue_brick_main_street_pilot/boards.py artifacts/bm/v006
python3 tools/catalogue_brick_main_street_pilot/verify.py artifacts/bm/v006
python3 -m pytest tools/catalogue_brick_main_street_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/bm/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/historical_brick_main_street/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: v004 refused with two P1s (open slots through the
  frieze beside the piers, and a flat flue quad that flickered from afar;
  `evidence/independent-review-v004.json`). v005 refused with one P1 (the shop partition
  sharing a face with the lobby return; `evidence/independent-review-v005.json`). v006
  passes: no P0, no P1 and seven P2s (`evidence/independent-review-v006.json`). Open: bed
  joints only above the ground floor, with moiré on the east and back walls; door glass 1 mm
  and skylight glass 5 mm over solid; sparse lacework; the rear-corner piers not built; the
  coping end and the south-east pedestal sharing the party-wall plane at x = 15.00 over
  0.075 m², high up, which flickers close up; a small dark slot in the shopfront head over the
  right shop's column; and simplified parapet panels, frieze consoles and colonnette bases.
  The review approves the asset only, not runtime use or publication.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
