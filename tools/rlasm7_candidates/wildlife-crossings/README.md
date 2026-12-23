# Wildlife crossings: mountain, city and shared

Built 23 December 2026. Import in metres and keep the native height. Front faces +Z, up is Y, grade is 0. The file without a suffix is for close views; LOD1 to LOD3 are lighter versions with the same footprint and anchor.

| Building | Archetype / variant | W x D x H (m) | Triangles full / 1 / 2 / 3 | Full file |
|---|---|---|---|---|
| Mountain-Wildlife-Overpass | original concept, no reference | 100.87 x 164.0 x 20.23 | 51,872 / 24,752 / 6,223 / 1,524 | 3.98 MB |
| City-Wildlife-Crossing | original concept, no reference | 84.0 x 176.0 x 19.18 | 52,402 / 27,290 / 4,917 / 1,980 | 4.00 MB |
| Shared-Wildlife-Crossing | original concept, no reference | 92.0 x 376.05 x 17.38 | 77,960 / 45,644 / 9,363 / 2,820 | 5.85 MB |

## Two ways to use them
1. **Now:** in a project you can edit, open "Import your building" and choose the .glb without a LOD suffix. Units are metres. Fixed length, with sample roads under the arches.
2. **As a drawn bridge, after registration:** `drawn-bridge-kit/` holds the parts for City Prompt's `source-span-bridge-v1` adapter: rigid ends, a repeating 30 m arch bay and a 20 m habitat tile that never stretches. The drawn parts contain no roads. `profile-draft.json` has the dimensions and hashes.

| Drawn route | Width | Length range |
|---|---|---|
| Mountain | 101.4 m overall, 60 m deck | 149 to 284 m |
| City | 81.0 m overall, 50 m deck | 161 to 296 m |
| Shared | 85.0 m overall, 58 m deck (about 50 m habitat, 7.2 m path and bike lane) | 361 to 496 m |

## To register the drawn versions (Codex)
- Work from `origin/deployment-version`, in a branch. Follow docs/ARCHETYPE_RUNTIME_INTEGRATION.md.
- Add a street archetype for wildlife crossings (text insertion only), then replace the placeholders in each draft: `sourceArchetypeId`, `referenceSha256`, `thumbnailUrl`.
- Copy the part files to `frontend/public/street-kits/pilots/<id>/`, add the profile to both `nativeBridgePilots.json` files and the id to `SOURCE_BRIDGE_SOURCES`.
- Shared crossing: `trafficKind` is `cycle`, with walking paths declared for the deck and both approaches. The path touches down level at both ends of the drawn route, 25.2 m to one side of its centreline and about 155 m from the arches. Automatic path connections there need new code in `bridgeGroundApproaches.ts` and `native_bridge_clearance.py`.
- Mountain and city: `trafficKind` is set to `walk` because the adapter has no wildlife value. No walking paths are declared, because people are not meant to be on the deck. The city archway runs across the route and needs its own clearance check.
- Do an independent review and the ordinary browser trial before release.

## Checked
- Khronos glTF Validator on all assembled files and parts: 0 errors, 0 warnings.
- City Prompt `inspect_glb` (deployment-version b576b8bd): all 12 assembled files accepted.
- City Prompt display functions in Node: all three full models keep their colours, size and grade.
- City Prompt `sourceSpanBridgeLayout`: four lengths per bridge laid out and rendered; too-short routes refused.
- City Prompt `validate_source_bridge_profile`: refuses the unregistered ids, as designed, and passes all three drafts when the ids are registered in a test.
- Same-facing coplanar overlap scan on the 12 assembled files: none.
- City Prompt `sourceSpanBridgeWalkingHeight` on the shared crossing at 361, 376 and 496 m: every sampled path point supported, steepest grade 5.0%.
- Viewer in headless Chrome at 400 px.

## Not checked
- The live app, drawing a route in the browser, save and reopen, slopes and laptop frame rates.
- Structure, road clearance, drainage and whether animals would use it.

## Design basis
- Mountain: the general type of the Peter Lougheed Wildlife Overpass near Canmore (twin steel arches, each over 24 m, about 60 m wide). It is not a copy or a survey of it.
- City: a 50 m deck, the low end of the 50 to 70 m recommended for four-lane highways in North America (Clevenger and Huijser 2011, cited in PeerJ 14371). Putting people underneath is this design's own idea.
- Shared: a 2.85 m footpath and a 4.05 m two-way bike lane with a 0.3 m divider. The path runs straight off each end at 5% without level rest landings. Widths, landings, guards and accessibility have not been checked against City or provincial standards. Sharing a deck with people may reduce wildlife use; the separate-archway city version avoids that.
- On the mountain and city versions, approach slopes average 18 percent and peak near 22 percent. They are for animals, not people.
- The deer, coyote and jackrabbit are City Prompt's own placed-wildlife models. They and the simple people and cyclists appear only in the assembled files.

Rebuild: `cd source && mkdir out && python3 wild.py` (needs numpy, shapely and trimesh; the animals and wkit.py also need the City Prompt repository). `render.py` needs bpy.
