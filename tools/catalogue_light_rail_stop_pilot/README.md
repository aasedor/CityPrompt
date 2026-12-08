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
  - Seven transverse ribs evenly spaced, about 2.37 m apart, tapering from the beam to the
    ring, each with a warm LED strip under it.
  - A spine 0.12 m wide under the crown from tip to tip, its ends inside the ring, with its own
    LED strip.
  - A beam on the columns, its underside 3.05 m above the platform, carrying the ribs.
- **Columns:** six slender round stainless columns, 0.11 m across, on one line 1.47 m in from
  the street-side edge, symmetrical about the middle, with a wider bay in the middle over the
  bench.
- **Furniture:**
  - Two real-time displays hung from the beam on rods, each inside its bay: dark faces set back
    in a bezel on both sides, with two lines of amber blocks for the text.
  - A navy ticket machine against its column and a timber bench in front of the columns; a
    network map in a steel case.
  - Glass windscreens on the street side, 2.85 m high, their frames on the backs of the columns.
  - Patterned screens across both ends, with three nested rectangles of bars set through the
    glass.
- **Size:** 30.0 m by 4.4 m by 3.78 m to the top of the edge ring, 5,058 triangles in 12 clay
  roles, 0.3 MB, and no textures. Every flat-colour face is a solid block: nothing lies on
  another surface.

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
5. **Ribs.** The roof view shows seven ribs evenly spaced and independent of the columns, and a
   spine along the middle to both tips. Built so; the beam carries the ribs between columns.
6. **Catalogue depth.** The catalogue suggests a 7 m deep plot; the references show a 4.4 m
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
| `test_light_rail_stop.py` | Generator tests: byte-for-byte rebuild, container, platform and ramps, tactile strips, canopy, round columns and beam, even ribs and the spine, furniture, displays clear of the columns, solid faces, windscreens, end screens and entrances |
| `candidate.json` | The recorded candidate: hash, bounds, heights, entrances and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_light_rail_stop_pilot/build.py --output artifacts/lr/v002 --version 2
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_light_rail_stop_pilot/render.cjs artifacts/lr/v002/light-rail-stop-steel-glass-clay-v002.glb artifacts/lr/v002/renders
python3 tools/catalogue_light_rail_stop_pilot/boards.py artifacts/lr/v002
python3 tools/catalogue_light_rail_stop_pilot/verify.py artifacts/lr/v002
python3 -m pytest tools/catalogue_light_rail_stop_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Pass `render.cjs` a path relative to the repository root. Review builds live under
the ignored `artifacts/lr/`. The references are Git LFS files:
`git lfs pull --include="frontend/public/archetypes/buildings/urban_light_rail_stop/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: v001 refused with two P1s (a display pierced by a
  column, and display faces, the machine screen and the slot laid 1 mm over their housings,
  which flickered at range) and five P2s (`evidence/independent-review-v001.json`). v002
  passes: no P0, no P1 and four P2s (`evidence/independent-review-v002.json`). The canopy
  glass is one sheet on the ring with no joints or clamps at the ribs; the round ends
  cantilever 3.7 m with no end posts; the LED strips barely read in the street view; and the
  tubes and ring are flat-shaded close up. The review approves the asset only, not runtime
  use or publication.
- Gate A: pass (the three images show one shelter).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
