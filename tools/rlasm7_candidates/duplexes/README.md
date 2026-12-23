# Six Hybrid RLASM 7.0 duplexes

Built 22 December 2026. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Edwardian-Semi | brick_rowhouse_terrace / edwardian_semi_detached | 13.63 x 16.13 x 11.9 | 14,020 / 5,670 / 1,228 / 370 | 0.98 MB |
| Hydrostone-Duplex | hydrostone_neighbourhood_house / hydrostone_duplex_version | 16.99 x 22.67 x 12.85 | 14,859 / 7,421 / 2,035 / 647 | 1.03 MB |
| Prairie-Bilevel-Duplex | original concept, no reference | 18.1 x 18.62 x 7.05 | 5,792 / 2,706 / 1,354 / 180 | 0.37 MB |
| Farmhouse-Semi | original concept, no reference | 12.98 x 20.27 x 11.17 | 8,218 / 4,878 / 1,060 / 266 | 0.49 MB |
| Corner-Lot-Duplex | original concept, no reference | 17.32 x 16.12 x 9.95 | 11,842 / 4,818 / 1,352 / 296 | 0.83 MB |
| Double-Porch-Duplex | original concept, no reference | 10.14 x 18.91 x 11.75 | 7,475 / 4,237 / 1,414 / 172 | 0.51 MB |

## Checked
- Khronos glTF Validator: 0 errors and 0 warnings on all 24 files.
- City Prompt `inspect_glb` from deployment-version 4b4b909af: all 24 accepted.
- Same-facing coplanar overlap scan: none found.
- Three.js r170 in headless Chrome at 400 px wide: all six full models and one LOD2 displayed.

## Not checked
- The live editor, save and reopen, sloped terrain and student laptop frame rates.
- Independent review and owner approval, which the catalogue workflow requires. These are candidates.

## Inference
- Edwardian Semi and Hydrostone Duplex follow catalogue reference sheets. Their rears and all dimensions are estimated.
- The other four are original concepts with no reference image. RLASM works from a reference, so each needs one, plus an archetype entry, before catalogue review.
- Hydrostone Duplex is slightly over the 1 MB house budget at 1.03 MB.
- The shared kit changed after the first five buildings, so use this source folder only for these six.

Rebuild: `cd source && mkdir out && python3 d1_edwardian.py` (needs numpy and shapely). `render.py` needs bpy.
