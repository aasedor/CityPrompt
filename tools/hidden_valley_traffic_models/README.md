# Hidden Valley traffic calming models

This package contains eleven candidates for the City Prompt detail picker. The files are staged for a later combined release. This branch leaves the live catalogue, saved scenes and engineering drawings unchanged.

| Assembly | Variants |
| --- | --- |
| Yellow curb with keep-right sign | Single face or two opposing faces |
| Yellow curb with pedestrian crossing sign | Single face |
| Yellow curb with stacked signs | Crossing on both sides and keep-right on one or both sides |
| Yellow curb with striped object marker | Single face |
| Yellow curb with delineator | White or yellow |
| Roadside pole and panel | WA-50 or Maximum 40 |
| Speed cushion | One marked, ramped module |

The existing plain yellow curb stays in the live catalogue. Keep existing model IDs intact when adding these variants.

## Retrieve and verify

From the repository root, with Git LFS installed, run

```sh
git lfs pull --include="tools/hidden_valley_traffic_models/assets/*"
python tools/hidden_valley_traffic_models/verify.py
```

[The manifest](manifest.json) records candidate IDs, filenames, SHA-256 hashes and measured GLB dimensions in metres, ordered by width, depth and height. The 448 × 300 PNGs are picker thumbnails. All models have embedded textures. Each curb and its fitting move as a single object.

## Placement and review

Use Y up, with the primary sign face toward +Z. Seat Y = 0 on the support surface at the pole axis or cushion centre. Translate and rotate around Y at the original scale. Check the longest edges against the road grade. The cushion uses the first C-101 bank module as a flat example. Its local axes follow the crest and its markings face the two approaches. The two freestanding signs have their site position and bearing removed. These assets carry no project coordinates.

The eight curb GLBs match the local Hidden Valley editor assemblies byte for byte. The three other models use the pilot's road feature geometry from `fc2323a9cff268402f8d8e15567a5aef25d16ac8`. Each model was loaded through Three.js GLTFLoader locally and inspected from front, rear and both sides. The measured base was zero within 0.01 mm. Sign selection, panel artwork, post heights and cushion profile are illustrative pending field verification.

For integration, add the models and thumbnails to the runtime asset bundle, map their paths to the catalogue, and register the same IDs in the API detail allowlist. Verify support, approach direction, occlusion, editing and save/reopen for all variants in a disposable native project before activation. Live editor registration, sloped-road checks and deployment remain pending.
