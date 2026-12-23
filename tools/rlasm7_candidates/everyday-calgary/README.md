# Everyday Calgary buildings, Hybrid RLASM 7.0

> In this repository the house and walk-up below are superseded by `../house-and-walkup-review/`, so their first-version models are not included here.

Built 22 December 2026. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Suburban-Front-Garage-House | original concept, no reference | 9.32 x 16.4 x 8.93 | 4,655 / 2,537 / 863 / 199 | 0.31 MB |
| Detached-Double-Garage | original concept, no reference | 7.01 x 7.46 x 4.41 | 1,122 / 630 / 272 / 62 | 0.08 MB |
| Garage-Suite | original concept, no reference | 8.57 x 10.35 x 7.8 | 3,608 / 1,724 / 378 / 80 | 0.22 MB |
| Walk-Up-Apartments-1970s | original concept, no reference | 25.0 x 17.1 x 11.35 | 7,180 / 4,350 / 1,488 / 288 | 0.49 MB |
| Community-High-School | original concept, no reference | 82.22 x 55.42 x 13.72 | 12,946 / 6,484 / 1,948 / 516 | 0.89 MB |
| Community-Hockey-Arena | original concept, no reference | 71.2 x 47.84 x 12.32 | 8,960 / 4,670 / 1,030 / 258 | 0.62 MB |
| Supermarket | original concept, no reference | 62.1 x 53.1 x 9.66 | 6,345 / 3,204 / 820 / 392 | 0.46 MB |
| Supermarket-With-Parking | original concept, no reference | 62.1 x 94.1 x 9.66 | 7,905 / 4,144 / 1,456 / 442 | 0.59 MB |

## Checked
- Khronos glTF Validator: 0 errors and 0 warnings on all 32 files.
- City Prompt `inspect_glb` from deployment-version 207bcf24: all 32 accepted.
- Same-facing coplanar overlap scan: none found.
- Three.js r170 in headless Chrome at 400 px wide: all eight full models and one LOD2 displayed.

## Not checked
- The live editor, save and reopen, sloped terrain and student laptop frame rates.
- Independent review and owner approval, which the catalogue workflow requires. These are candidates.

## Inference
- All eight are original concepts of typical Calgary building types. None copies a specific building and none has a reference image.
- Before catalogue review, each needs reference images and a catalogue entry.
- Dimensions are typical values chosen by the builder, not measurements. They have not been checked against the Land Use Bylaw or building code.
- Interiors are shallow rooms behind the glass. The arena has no modelled rink. Sign bands are blank.
- The parking lot is flat, so Supermarket-With-Parking suits level sites. Use Supermarket alone elsewhere.

Rebuild: `cd source && mkdir out && python3 e1_suburban.py` (needs numpy and shapely). `render.py` needs bpy.
