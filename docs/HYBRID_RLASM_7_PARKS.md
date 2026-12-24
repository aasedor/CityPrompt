# Hybrid RLASM 7.0 for parks

Drawn parks in Design · 24 December 2026

## Try it

Open **Design → Create park**, choose **Draw park boundary on map** and finish a valid polygon. Choose a starting design under **Hybrid RLASM 7.0**. Set the size, then change the centre, paths, vegetation, seating, colours or other design controls. Click **Place park** to save a new park or **Update park** to accept an edit. The GLB button exports the current detailed geometry. The size controls act on the outline as it was when the editor opened. Switching sizes during a preview does not compound the changes.

For an original design, use **Design from a photo · AI** after drawing the site. Add up to four reference images and an optional description. Review the credit quote, then choose **Generate from photo**. The API uses the existing landscape schema. The client keeps the returned paths, planting outlines, tree form, paving, counts and centrepiece, marks that recipe as `custom` and builds it against the actual boundary. The renderer never selects a nearest preset. The layout uses the supported landscape features, so a direct copy of the photograph is unlikely. Searching for additional public views is opt-in on a drawn site. The site diagram uses relative distances. Only the relative plan and any selected images and design inputs go to the provider.

Set `STUDIO_PARK_MONTHLY_CREDITS=1000` on the API for an independent UTC monthly park allowance. Existing account credits, editor access and the maximum of 40 credits per submission still apply. Photo selection, changes to controls and placement do not call the provider.

The five free presets produce procedural designs without submitting a generation job. **Use standard creator** switches back to the standard settings and restores the original boundary. Choosing a different starting design replaces the current landscape settings. Selecting a 75% or 125% boundary multiplies both length and width. It yields 56.25% or 156.25% of the original area. An invalid resize leaves the original outline visible and blocks placement until the student chooses another size.

The new controls require a drawn outline. Existing rectangular and drawn recipes stay on the original renderer until the user selects this method. The free presets leave the catalogue, active building method, AI provider schema and credits unchanged. The landscape implementation uses the native TypeScript and Three.js creator so the same parametric model runs in the editor, preview and export. It carries over the Hybrid 7.0 authoring principles of explicit dimensions, authored landmarks, deterministic regeneration, grouped materials, anchored detail levels and exported-model inspection.

## How to author another landscape

1. Define the design intent in `hybridPark.ts`. Use a new stable style identifier and include it in the strict backend `HybridPark7` union. Keep saved recipes compatible. Use a new method revision if changing old designs would be destructive.
2. The zone coordinates own the footprint. `parkFrame` checks 3–32 corners, a simple polygon, minimum area 200 m², usable central width 10.5 m and maximum diagonal 220 m. The nominal width and depth are legacy recipe fields. The displayed area and fit come from the actual vertices. Local X/Z coordinates use metres, Y is up.
3. Build from the largest clear court. Keep usable entrance links from the existing site context and exclude planting and furniture from walking space. Recompute any secondary walks into long recesses. A nearby path is a connection only when a tested approach can reach the internal circuit. Authored internal paths end at the boundary. A validated pedestrian link can continue to the path outside it.
4. Hold physical equipment, seats and path widths fixed. Replan walks, planting extents and intervals, then reduce counts if the available space requires it. Shared equipment belongs in `hybridLandmarks.ts`. Fit features by their outer envelope, including crowns and lights. Keep the same court origin for all four tiers. Cut walk and court footprints out of the turf top so competing surfaces cannot hide the path.
5. Use a few material groups and linear vertex colours. Keep the full model for editing and GLB export. The globe uses the existing 260, 650 and 1,400 m distance thresholds with a tolerance band. Capture mode requests the full model. The generator builds a new tier on demand. Verify switching in the globe when changing these tiers.
6. Test one site before expanding the matrix. Inspect the reimported model from above, obliquely and at walking height. Save all three sizes, verify the zone after reopening and compare the actual geometry of fixed features. Require independent visual approval and the runtime review before any catalogue or classroom promotion.

## Reproduce locally

Use the project frontend dependencies, a local Chrome installation available to Playwright, and an external output directory. Commands below use PowerShell from the frontend. Pass `--headed` to the browser scripts to see the test window. Keep the project backend and any live credentials out of the browser test. The QA host uses a local survey grid at Calgary latitude, City Prompt's polygon closure function, the actual park creator and a browser-local test store. It supplies only a disabled provider availability response. The generation controls make no paid calls.

```powershell
$qa = Join-Path $env:TEMP ('cityprompt-parks-' + [guid]::NewGuid().ToString('N'))
npm run test -- run src/features/designCreator src/components/viewer/globe/drawingGeometry.test.ts src/components/viewer/globe/parkAccessConnections.test.ts --maxWorkers=3
npm run type-check
node scripts/hybrid-park-qa/qa.mjs "$qa/Pilot" --pilot
# Inspect the memorial garden views before continuing.
node scripts/hybrid-park-qa/qa.mjs "$qa/Models"
node scripts/hybrid-park-qa/sheet.mjs "$qa/Models"
node scripts/hybrid-park-qa/lab.mjs "$qa/Playground"
# Point GLTF_VALIDATOR_DIRECTORY at the installed Khronos gltf-validator package.
node scripts/hybrid-park-qa/validate.mjs "$qa/Models"
blender --background --factory-startup --python-exit-code 1 --python scripts/hybrid-park-qa/reimport.py -- "$qa/Models"
```

The lab uses port 5174 on 127.0.0.1 for the duration of the browser checks. Open the resulting Local-park-studio.html file in Chrome to use the independent test host without a running server. **Place park** persists a test drawing in that browser. Close the initial dialog to see quick-start parcels and previous local placements. The GLBs and JSON zone recipes in Models are independent of that storage.

From the backend, provide a disposable local PostGIS database through `CITYPROMPT_TEST_DATABASE_URL` using the repository's asyncpg convention. Set `PARK7_TEST_DRAFTS` to the Models directory and run the following with the backend Python environment.

```powershell
python -m pytest -q tests/test_hybrid_park7.py tests/test_studio_design.py tests/test_studio_landscape.py
```

The HTTP test uses an isolated schema, a fixture project owner and a fresh DB session per request. It creates each zone at 100%, updates to 75%, 125% and 100%, reads it back after each write, checks the polygon and recipe, then removes that test zone. Check that no tests were skipped. The local browser test and API test are separate. They do not establish production authentication, satellite or terrain rendering, or live project persistence.

## Release limits

- These are planning concepts. Fixed landmarks keep their dimensions while the site changes. The formal gardens are stronger than the naturalistic park. Gardens share a central court and two principal axes. Large natural sites would benefit from varied path networks, denser layered planting and stronger local topography.
- All 3D checks use level plots. There is no new terrain sampling, drainage, slope compliance, vehicle access or playground safety certification. The regular globe retains its existing prepared-site height selection. Inspect a real irregular parcel, its sloped edges and adjoining sidewalks in the full application before release.
- UI resizing checks the existing site and overlap rules. A narrow outline may lose features. Published access and editing support require the separate runtime checklist.
- GPU identification, assembly time and mesh counts are diagnostics. Frame rate, switching stalls, memory growth and student laptop limits require a navigation benchmark.
