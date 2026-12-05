# Light rail stop pilot: Steel & Glass Shelter

An RLASM 6.1 architectural-clay model of `urban_light_rail_stop` / `stop_steel_glass_shelter`
(variant 0, "Steel & Glass Shelter"), generated in pure Python from measured constants. It is a
local pilot: not in the catalogue, not runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Platform:** an island platform 30 m long and 4.4 m wide, 0.30 m above the road for level
  boarding onto a low-floor tram.
  - 1:12 ramps 3.6 m long at both ends.
  - A lighter coping along the track edge; tactile strips 0.5 m wide along both edges,
    running down the ramps.
- **Canopy:** laminated glass 18.5 m by 4.3 m, a stadium in plan, vaulted gently across: 3.25 m
  above the platform at the edges and 3.45 m at the crown.
  - A stainless edge ring with a small upstand.
  - Eight transverse ribs, one over each column and one at each end of the straight, tapering
    from the beam to the ring, each with a warm LED strip under it.
  - A member under the crown and a beam on the columns, its underside 3.05 m above the platform.
- **Columns:** six slender stainless columns on one line 1.47 m in from the street-side edge,
  symmetrical about the middle, with a wider bay in the middle over the bench.
- **Furniture:**
  - Two real-time displays hung from the beam on rods, amber on both faces.
  - A navy ticket machine and a timber bench against the columns; a network map in a steel case.
  - Glass windscreens on the street side between the columns.
  - Patterned screens across both ends, with three nested rectangles inlaid on each.
- **Size:** 30.0 m by 4.4 m by 3.78 m to the top of the edge ring, 3,688 triangles in 12 clay
  roles, 0.2 MB, and no textures.

## Sources and conflicts

| Role | File | Use |
|---|---|---|
| Street view | `variant_0.png` | Canopy, columns, displays, furniture, end screens (fitted camera) |
| Oblique | `variant_0_angle_60.jpg` | The stadium outline, ribs, street-side glass, furniture depth (fitted camera) |
| Roof | `variant_0_angle_90.jpg` | The canopy in plan, ribs, platform width, tactile strips |

The three images show one shelter, so Gate A passes. Scale and conflicts:

1. **Scale.** No image carries a ruler. The ticket machine is taken as 1.85 m high and 0.87 m
   wide and the bench seat as 0.45 m high. On that scale the street view gives the canopy
   18.5 m by 4.3 m, and the roof view gives the same length-to-width ratio. The roof view's
   rails would give a canopy about 35 m long, but its own lanes and windows disagree with its
   rails; the furniture in two views governs.
2. **Size in the oblique.** Fitted alone, the oblique cannot separate size from distance: the
   built size fits it as well as a canopy a fifth or more shorter. The street view governs.
3. **Furniture depth.** Fitted alone, the street view puts the ticket machine and bench on or
   behind the column line; the oblique and roof view show them in front of it, against the
   columns. Built with the machine's back 0.06 m and the bench's 0.18 m in front of the column
   line.
4. **Columns.** The street view shows five or six uprights at uneven spacing. Built six columns
   symmetrical about the middle, so the right end of the street view reads about one bay off.
5. **Catalogue depth.** The catalogue suggests a 7 m deep plot; the references show a 4.4 m
   platform. The images govern.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions. The ramps
are inferred: the references do not show the platform ends. Lettering, the map and the
machine's branding are flat colour.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 17 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 76 deterministic delivery checks; writes `delivery-verification.json` |
| `test_light_rail_stop.py` | Generator tests: byte-for-byte rebuild, container, platform and ramps, tactile strips, canopy, columns and beam, ribs, furniture, displays, end screens and entrances |
| `candidate.json` | The recorded candidate: hash, bounds, heights, entrances and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_light_rail_stop_pilot/build.py --output artifacts/lr/v001 --version 1
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_light_rail_stop_pilot/render.cjs artifacts/lr/v001/light-rail-stop-steel-glass-clay-v001.glb artifacts/lr/v001/renders
python3 tools/catalogue_light_rail_stop_pilot/boards.py artifacts/lr/v001
python3 tools/catalogue_light_rail_stop_pilot/verify.py artifacts/lr/v001
python3 -m pytest tools/catalogue_light_rail_stop_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Pass `render.cjs` a path relative to the repository root. Review builds live under
the ignored `artifacts/lr/`. The references are Git LFS files:
`git lfs pull --include="frontend/public/archetypes/buildings/urban_light_rail_stop/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: pending.
- Gate A: pass (the three images show one shelter).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
