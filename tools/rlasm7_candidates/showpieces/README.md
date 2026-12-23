# Five showpiece buildings, Hybrid RLASM 7.0

Built 23 December 2026. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Hoodoo-Tower | original concept, no reference | 29.68 x 31.58 x 65.6 | 32,216 / 18,701 / 4,491 / 1,398 | 1.86 MB |
| Aurora-Hall | original concept, no reference | 72.0 x 50.0 x 23.77 | 12,092 / 6,323 / 1,684 / 396 | 0.92 MB |
| Ribbon-Rink | original concept, no reference | 54.0 x 53.56 x 15.52 | 15,288 / 8,311 / 3,211 / 358 | 1.00 MB |
| The-Living-Bridge | original concept, no reference | 86.85 x 23.55 x 20.57 | 34,426 / 17,316 / 5,312 / 1,544 | 2.48 MB |
| Wild-Rose-Lookout | original concept, no reference | 32.8 x 32.8 x 45.65 | 19,549 / 8,826 / 2,868 / 1,119 | 1.12 MB |

## Use one now
In a City Prompt project you can edit, open "Import your building", choose the .glb without a LOD suffix, keep units on metres, then click the site.

## Checked
- Khronos glTF Validator: 0 errors and 0 warnings on all 20 files.
- City Prompt `inspect_glb` from deployment-version b576b8bd: all 20 accepted.
- City Prompt display functions from the same commit (building-only scene, architectural clone, footprint frame, placement, ground footprint), run in Node on the five full models: nothing removed, colours and materials kept, scale 1.0, base at grade.
- Same-facing coplanar overlap scan: none found.
- Three.js r170 in headless Chrome at 400 px wide: all five full models and one LOD2 displayed.

## Not checked
- The live app, save and reopen, sloped terrain and student laptop frame rates.
- Independent review and owner approval, which the student catalogue requires.

## Inference
- All five are original concepts with no reference images. Dimensions are design choices, not checked against structure, building code or the Land Use Bylaw.
- The Living Bridge brings its own piece of road underneath, because City Prompt masks the map under an imported building. It suits a flat site and does not span a real road.
- Wild Rose Lookout LOD3 is 6% of the full model, slightly over the 5% guide.
- Interiors are shallow rooms behind the glass. The concert hall has no modelled auditorium.

Rebuild: `cd source && mkdir out && python3 w1_hoodoo.py` (needs numpy and shapely). `render.py` needs bpy.
