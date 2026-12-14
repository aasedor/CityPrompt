# Park and street references in Direct 3D images

## Current behaviour

The Direct 3D path passes the captured instance manifest and pixel counts to `collectDirect3DArchetypeReferences`. The collector uses those counts to retain visible buildings and attaches their exact variant references when available. For parks and streets, the original 3D colours and materials guide the provider. A full catalogue card could show features hidden by trees, grade or the camera angle. The Scene presentation mode uses its geometry-only contract.

The free checks captured the same downtown scratch project's aerial and oblique views. The aerial capture shows the road network and open space in plan. The oblique capture shows how much of the ground and paths stays visible behind buildings. These are original 3D captures from `phase2-p1-docked-1366x768-aerial-free-capture.png` and `phase2-p1-retry-1440x900-oblique-free-capture.png` under the local test artifacts. A third street-level source contained a bench but lacked enough authored scene coverage for the comparison. The free action makes no provider request, so it cannot measure the effect of attached reference images.

## Paired tests for review

| Source view | Keep fixed across the pair | Review |
| --- | --- | --- |
| Anderson aerial with a visible park and primary street | Saved revision, camera, source PNG, output size, prompt, style and model | Park paths and edges, lane count and connected streets |
| Beltline oblique with buildings partly hiding both areas | Same inputs as the baseline within this pair | Structural openings, tree placement, road alignment and scenery behind the obstructions |
| Anderson pedestrian view at a visible park edge | Same inputs as the baseline within this pair | Pedestrian and cycling routes, surface changes, absent facilities and fixed landmarks |

For each scene, start with the free source and use the existing building-reference list in the first request. Keep the same building references in the second and add the largest eligible visible park and street only if capacity remains. Rank the candidates by visible authored pixels, require the exact archetype images and include at most one of each. Keep the existing provider limits of eight total references and seven for Gemini. Compare the results at the same scale beside the source view and note any changed or newly introduced features.

The comparison calls for six Gemini Nano Banana 2.1 requests at 1K, two per scene. Published image output is USD 0.0336 per image, or about USD 0.20 total. Allow roughly USD 0.26–0.45 including inputs and thinking, with a proposed USD 1.00 approval cap. Spend so far is USD 0. [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-2.1)

The classroom release retains the existing reference selection while the comparison and Andrew's decision are pending.
