# Mile End triplex pilot: Cafe Ground Floor

An RLASM 6.1 architectural-clay model of `mile_end_cultural_triplex` / `mile_end_cafe_ground`
(variant 0, "Cafe Ground Floor"), generated in pure Python from measured constants. It is a
local pilot: not in the catalogue, not runtime-tested and not approved for publication.

![Oblique board](evidence/phone-oblique.jpg)

## What the model is

- **Body:** a three-storey buff-brick corner block, 14.2 m along the street and 14 m along the
  side street.
  - The ground floor sits one step (0.15 m) above the paving, on a concrete plinth.
  - Concrete string courses mark the two upper floors, and a thin roof slab 0.3 m thick (9.65 to
    9.95 m) stands 0.1 m proud of the brick, 0.2 m over the corner loggia.
  - The brick has mortar bed joints on every face, reveal, loggia side and parapet, and head
    joints on the two street faces.
- **Street front, west to east:**
  - a brick pier, then a bay recessed 1.2 m on every floor: a glazed shop front below and
    balconies on both upper floors, each with a picket rail, a tile band and glazed doors;
  - the middle wall, with a tall blue-and-white tile mural across both upper floors (a robed
    friar with a halo, a cowl and a cord, holding a book, a lily stem beside him, under an
    arched field in an ornamented frame), and the cultural centre's glazed doors under a sign
    band below;
  - the corner: on both upper floors a loggia wraps the corner round a glazed corner room. A
    tile panel 1.5 m wide closes its west end; the room's glass runs three wide panes along the
    front and turns the corner 0.7 m behind the side street face, to a short brick end wall.
    The slabs stand 0.2 m proud with 1.07 m picket rails; the cafe's glazed shop front wraps
    the corner below.
- **Side street:** three window bays on both upper floors with a tile panel under each
  window and shop fronts below; then a bay recessed 1.2 m, with solid guards and glazed doors
  on both upper floors over the recessed residential entry, the string courses running across
  it; then an end pier.
- **Back and west:** the back has inferred windows and a service door; the west face is a
  blank party wall, as a lower building stands against it in every image.
- **Roof:** a patterned tiled ledge slopes up from the slab's edge to a brick parapet set back
  0.7 m on the front and both sides, its top at 10.72 m; at the back the parapet stands on the
  wall line. A brick stair house
  with a door and four condensing units stand on the membrane roof.
- **Inside:** floors, ceilings, the room faces of the walls round every loggia and bay, and
  partitions landing on piers, behind every opening.
- **Size:** with 1.5 m of paving along the front and side street the model is 15.7 m by
  15.6 m by 12.9 m, with about 36,100 triangles in 17 clay roles, 2.0 MB, and no textures.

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
5. **Roof slab.** The v005 review read the slab's top at about 9.85 m. Measured on the corner
   slab edges in the street view (deck to deck 172 px for 3.1 m; the upper deck to the roof
   slab's underside 175 px and to its top 193 px), the underside is about 9.65 m and the top
   about 10.0 m. Built 9.65 to 9.95 m, with the ledge and parapet 0.3 m lower than v005.
   The v006 review matched like edges (the 193 px top also takes in the dark joint and part
   of the ledge) and puts the slab at about 9.50 to 9.75 m, about 0.2 m lower than built; it
   graded that optional.
6. **Side street.** The oblique shows three tile-panelled window bays, then the recessed bay
   (about y 11.9 to 13.5 m) and an end pier; the street view is too foreshortened to measure
   them.

`prework-manifest.json` records the locks, measurements, conflicts and assumptions.

## Files

| File | Purpose |
|---|---|
| `build.py` | The generator. Writes the GLB, `build-report.json` and `prework-manifest.json` into a new directory |
| `cameras.json` | The 19 review cameras, including the fitted `match_front` and `match_oblique` and the orthographic `match_top` |
| `review.html`, `render.cjs` | Review renders in headless Chromium |
| `boards.py` | Four 1080 by 1920 phone boards: street, oblique, roof and construction |
| `verify.py` | 78 deterministic delivery checks; writes `delivery-verification.json` |
| `test_mile_end_triplex.py` | Generator tests: byte-for-byte rebuild, container, openings, joints on walls, reveals and parapets, parapet and ledge, loggias, the corner room's glass, the side bay, room faces and partitions, the roof slab, mural, side panels, stair house and doors |
| `candidate.json` | The recorded candidate: hash, bounds, heights, doors and review status |
| `evidence/` | Builder review, delivery verification and independent review records |
| `integration/` | The unapproved promotion package and the runtime review (every gate NOT TESTED) |

## Reproduce

```bash
python3 tools/catalogue_mile_end_triplex_pilot/build.py --output artifacts/me/v006 --version 6
python3 -m http.server 8765 --bind 127.0.0.1 &          # from the repository root
node tools/catalogue_mile_end_triplex_pilot/render.cjs artifacts/me/v006/mile-end-cafe-triplex-clay-v006.glb artifacts/me/v006/renders
python3 tools/catalogue_mile_end_triplex_pilot/boards.py artifacts/me/v006
python3 tools/catalogue_mile_end_triplex_pilot/verify.py artifacts/me/v006
python3 -m pytest tools/catalogue_mile_end_triplex_pilot
```

`build.py` refuses an existing directory, and `render.cjs` and `boards.py` never overwrite
a file. Review builds live under the ignored `artifacts/me/`. The references are Git LFS
files: `git lfs pull --include="frontend/public/archetypes/buildings/mile-end-cultural-triplex/*" --exclude=""`.

## Checkpoints

- Builder review: pass (`evidence/builder-pixel-review.json`).
- Independent architectural-clay review: v005 was refused with two P1 and eight P2
  (`evidence/independent-review-v005.json`): the corner room was too narrow, with an open
  brick-walled recess at the corner, and the side street showed four window bays where both
  references show three and a recessed bay. v006 answers both and the P2 notes, and passed on
  2026-12-03 with zero P0, zero P1 and two optional P2 (`evidence/independent-review-v006.json`):
  the tile panels read near-white with a few blue stripes where the references show a dense
  mid-blue pattern, and the roof slab sits about 0.2 m high.
- Gate A: pass (the three images show one building).
- Runtime integration: NOT TESTED. Publication and activation: not authorized. Only a
  person can activate the model.
