# Mile End triplex pilot: Cafe Ground Floor

An RLASM 6.1 architectural-clay model of `mile_end_cultural_triplex` / `mile_end_cafe_ground`
(variant 0, "Cafe Ground Floor"), generated in pure Python from measured constants. It is a
local pilot: not in the catalogue, not runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a three-storey buff-brick corner block, 14.2 m along the street and 14 m along the
  side street.
  - The ground floor sits one step (0.15 m) above the paving, on a concrete plinth.
  - Concrete string courses mark the two upper floors, and a concrete fascia band the roof
    edge at 9.55 to 10.25 m.
  - The brick has mortar bed joints, and head joints on the two street faces.
- **Street front, west to east:**
  - a brick pier, then a bay with a glazed shop front below and recessed balconies on both
    upper floors, each with a picket rail, a tile band and glazed doors;
  - the middle wall, with a tall blue-and-white tile mural of a robed figure with a halo
    across both upper floors, and the cultural centre's glazed doors under a sign band below;
  - the corner: on both upper floors a loggia wraps the corner round a glazed corner room,
    with a tile panel at its west end and slabs standing 0.2 m proud with 1.07 m picket rails;
    the cafe's glazed shop front wraps the corner below.
- **Side street:** four window columns on both upper floors with a tile panel under each
  window, shop fronts and the residential door below.
- **Back and west:** the back has inferred windows and a service door; the west face is a
  blank party wall, as a lower building stands against it in every image.
- **Roof:** a tiled ledge slopes up from the facade top to a brick parapet set back 0.7 m on the
  front and both sides; at the back the parapet stands on the wall line. A brick stair house
  with a door and four condensing units stand on the membrane roof.
- **Inside:** floors, ceilings and partitions behind every opening.
- **Size:** with 1.5 m of paving along the front and side street the model is 15.7 m by
  15.6 m by 13.2 m, with about 32,500 triangles in 16 clay roles, 1.8 MB, and no textures.

## Sources and conflicts

| Role | File | Use |
|---|---|---|
| Street view | `variant_0.png` | Facade composition, heights (fitted camera) |
| Oblique | `variant_0_angle_60.jpg` | Roof ledge, parapet, stair house, side street (fitted camera) |
| Roof | `variant_0_angle_90.jpg` | Tile band, stair house and units in plan; depth |

The three images show one building, so Gate A passes. Conflicts, settled as follows:

1. **Catalogue text.** It describes a narrow triplex about 8 by 12 m with exterior
   wrought-iron spiral stairs, an awning and bistro tables. All three images show a
   three-storey corner block about 14 m wide with recessed balconies, a tile mural and a corner
   loggia, and no exterior stair. The images govern.
2. **Width.** The catalogue allows at most 10 m of frontage; the fit gives 14.2 m.
3. **Depth.** The two fitted cameras hold the depth only loosely (12.8 to 20 m fit almost
   equally well). The roof view, corrected for the tilt shown by the front face it shows, gives
   about 14 m; built 14 m.
4. **Scale.** The upper floors are taken as 3.1 m floor to floor; at that scale the people in
   the street view stand about 2.2 m tall.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 18 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 76 deterministic delivery checks; writes `delivery-verification.json` |
| `test_mile_end_triplex.py` | Generator tests: byte-for-byte rebuild, container, openings, joints, parapet and ledge, loggias, mural, side panels, stair house and doors |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_mile_end_triplex_pilot/build.py --output artifacts/me/v005 --version 5
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_mile_end_triplex_pilot/render.cjs artifacts/me/v005/mile-end-cafe-triplex-clay-v005.glb artifacts/me/v005/renders
python3 tools/catalogue_mile_end_triplex_pilot/boards.py artifacts/me/v005
python3 tools/catalogue_mile_end_triplex_pilot/verify.py artifacts/me/v005
python3 -m pytest tools/catalogue_mile_end_triplex_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/me/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/mile-end-cultural-triplex/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: pending.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
