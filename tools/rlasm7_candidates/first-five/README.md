# Five Hybrid RLASM 7.0 buildings

Built 22 December 2026 from City Prompt catalogue references. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Charcoal-Gable-Fourplex | reference_charcoal_gable_fourplex / reference_charcoal_gable_fourplex_v1 | 24.9 x 16.11 x 10.9 | 14,994 / 8,338 / 2,924 / 660 | 0.95 MB |
| Plateau-Triplex | montreal_plateau_triplex / montreal_triplex_stone_base | 13.79 x 18.37 x 11.95 | 26,231 / 12,041 / 3,670 / 348 | 1.79 MB |
| Rooftop-Townhome-Midrise | rndsqr_terraced_mixed_use_midrise / rndsqr_midrise_inverted_rooftop_townhomes | 35.17 x 29.54 x 23.85 | 45,551 / 22,358 / 5,174 / 1,250 | 2.75 MB |
| Mass-Timber-Midrise | contemporary_midrise / mass_timber_biophilic_tower | 22.12 x 23.46 x 31.22 | 22,928 / 10,768 / 3,276 / 760 | 1.75 MB |
| Mass-Timber-Rec-Centre | contemporary_sustainable_rec_centre / rec_mass_timber_eco | 50.1 x 48.51 x 15.75 | 21,708 / 10,536 / 2,770 / 590 | 1.68 MB |

## Checked
- Khronos glTF Validator: 0 errors and 0 warnings on all 20 files.
- City Prompt `inspect_glb` from deployment-version 4b4b909af: all 20 accepted.
- Same-facing coplanar overlap scan: none found.
- Three.js r170 in headless Chrome at 400 px wide: all five full models and one LOD2 displayed.

## Not checked
- The live editor, save and reopen, sloped terrain, shadows on map tiles, and student laptop frame rates.
- Independent review and your approval, which the catalogue workflow requires. These are candidates.

## Method and inference
The original 7.0 build scripts were not available (over the Drive connector's size limit). This kit follows the published 7.0 notes, boards and the Fjord House file: vertex pigment, up to four materials, real openings with room depth, four tiers. Dimensions are estimated from the catalogue's suggested sizes and storey counts. The fourplex has one reference view, so its rear and roof are inferred. The other rears are inferred too. The triplex's back stair is a straight flight, simplified from the reference. The rooftop mid-rise's courtyard, stepping and gable count are simplified.

Rebuild: `cd source && mkdir out && python3 fourplex.py` (needs numpy and shapely). `render.py` needs bpy.
