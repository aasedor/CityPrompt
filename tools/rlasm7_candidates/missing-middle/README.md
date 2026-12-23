# Six Hybrid RLASM 7.0 missing-middle buildings

Built 22 December 2026. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Cedar-Black-Townhomes | rndsqr_missing_middle_townhomes / rndsqr_townhome_dark_wood_metal | 22.51 x 14.35 x 12.05 | 20,950 / 12,000 / 2,234 / 414 | 1.22 MB |
| Stacked-Suites-Townhomes | rndsqr_missing_middle_townhomes / rndsqr_townhome_stacked_suites | 28.65 x 15.55 x 13.06 | 19,584 / 10,780 / 1,878 / 604 | 1.17 MB |
| Victorian-Bay-Terrace | victorian_bay_window_terrace / victorian-bay-window-terrace-canted-red | 24.18 x 14.83 x 12.7 | 19,352 / 8,536 / 1,938 / 470 | 1.35 MB |
| Nordic-Timber-Courtyard | courtyard_family_housing / courtyard_family_scandinavian | 25.36 x 23.88 x 10.25 | 17,444 / 9,136 / 2,386 / 302 | 1.22 MB |
| Halifax-Clapboard-Walkup | halifax_painted_clapboard_row / clapboard_victorian_gothic | 15.93 x 16.25 x 13.9 | 10,273 / 5,877 / 1,379 / 291 | 0.68 MB |
| Corner-Cafe-Walkup | new_york_walk_up_tenement / tenement_1901_law | 19.07 x 15.4 x 16.12 | 24,138 / 10,828 / 2,718 / 474 | 1.70 MB |

## Checked
- Khronos glTF Validator: 0 errors and 0 warnings on all 24 files.
- City Prompt `inspect_glb` from deployment-version 4b4b909af: all 24 accepted.
- Same-facing coplanar overlap scan: none found.
- Three.js r170 in headless Chrome at 400 px wide: all six full models and one LOD2 displayed.

## Not checked
- The live editor, save and reopen, sloped terrain and student laptop frame rates.
- Independent review and owner approval, which the catalogue workflow requires. These are candidates.

## Inference
- All six follow existing catalogue references. Dimensions and home counts are estimated, and hidden rears are inferred.
- Cedar & Black Townhomes: one reference view only, so the roof and lane side are inferred.
- Victorian Bay Terrace: regularised to four matching homes. The reference mixes bay types along the row.
- Halifax Clapboard Walk-up: follows the picture. The catalogue text describes Gothic gables and bargeboards that the picture does not show.
- Corner Cafe Walk-up: squared off to a rectangular plan. The reference lot is angled. Sign bands are blank.
- Nordic Timber Courtyard: two storeys plus loft, with evenly spaced courtyard doors.
- Use this source folder only for these six, because the shared kit changed after the first five buildings.

Rebuild: `cd source && mkdir out && python3 m1_cedar.py` (needs numpy and shapely). `render.py` needs bpy.
