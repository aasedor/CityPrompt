# Test plan: build a test community and exercise every change

Run on Andrew's desktop against the **local** stack (localhost frontend, local database and storage), never against Cityprompt.ca or
Lux Modus. Use a **production build** (`vite build` + preview) for the final pass, and the dev server only while fixing.
Run it twice: **Phase 1** (merged work only) and **Phase 3** (after the packages).

## Setup

- Three local test accounts: `owner@test.local`, `editor@test.local`, `viewer@test.local` (local database only; never real people).
- Projects:
  - **"Jan2027 Test — Anderson"**: the main community. Site: the Anderson LRT Station park-and-ride lands west of Macleod Trail SW and east
    of Anderson Station Wy SW, the area the Lux testers used. Check that the Land Use Map shows City districts there (expect S-CRI, S-SPR and
    Direct Control parcels). If it doesn't, pick an equivalent vacant transit-adjacent site, and record which in `PROGRESS.md`.
  - **"Jan2027 Test — Beltline"**: a downtown/Beltline block, used for overlay, transit and policy-map checks (the testers' downtown site).
- Evidence: one screenshot per check, saved under `artifacts/jan2027-test/` (ignored by Git). Commit only `TEST-REPORT.md`
  with the file names, plus small selected images if `scripts/check_repository_blob_policy.py` allows.
- **Free only.** Use the free capture preview and free video preview. List every check that needs a paid render in the report's
  "Needs Andrew" section. Don't run paid renders.

## The community to build (Anderson)

1. Site boundary following the parcel, with ~8 corners. Then delete one corner (S11).
2. Land use study in Land Use Map Studio: rezone two existing parcels by clicking them, draw one custom zone, then edit a vertex on the map (S8).
3. Streets:
   - one arterial along the site edge (TAC Arterials),
   - one collector through the site, with a **custom cross-section** (change a lane width, swap a tree type, add a furnishing),
   - two local streets and one lane,
   - a **four-way intersection at about 90°**, a **T at about 60°**, and a **curved collector** junction,
   - a **walking path with a tight curve** (vertices about 5 m apart) (D10),
   - a **pedestrian bridge with ramps** connecting two paths at ground level, plus one road bridge (D3c).
4. Buildings, one or more from each category: Single Detached / Semi-detached, Rowhouse & Townhouse, Multi-Residential (low/mid-rise),
   Multi-Residential High-Rise, Mixed Use, Retail/Office/Hotel, Civic/Education/Recreation, Parking Structure. Include **each newly
   approved building** (D1), or each trialled one if approval is pending. Move one rotated building next to another to check that its
   rotation holds, and set its X/Y and rotation with the new numeric fields (D9).
5. Parks: at least four of the 13 new native parks (one per batch), plus the stormwater pond.
6. Ground surfaces: one new surface (must default to the high-contrast hatch, D5), change it to asphalt and compare with the lane's
   asphalt, then copy and paste it (D5).
7. Details: benches, trees, the e-scooter corral, **three people** with different actions and **two animals** (D6).
8. Import: one OBJ, one FBX, one Rhino 3DM (millimetres) and one PLY building. Check scale against a known dimension (D4).
9. Run **Map cleanup** once, confirm the preview and count, then use the Undo button (D11).

## Checks by package

### Site (Beltline + Anderson)
- Menu order and sections exactly as S1, in both the Site step and the Map layers drawer.
- Street names, then Street types: colours, legend and click card (S3).
- Transit in Site Context; old saved preferences restore; route filter; stop card (S4).
- Demographics card with density, and community areas drawn as areas, not broken lines (S5).
- City Data order; permit status colours; property assessment outlines on the ground, not up buildings; the suburban growth layer fixed or removed (S6, S6b).
- Land Use Map click → District card with uses, height and built-form rules with bylaw sections (S7).
- Policy maps: record cold/warm load times against the S9 targets; no tile-by-tile patchwork.
- Fill opacity slider (S11); GIS import button visible and a small Shapefile/GeoJSON imports (S12).

### Design (Anderson)
- Category labels in bylaw language; TAC street tabs; Freeways contains skeletal/freeway streets (D2, D3).
- Cross-section builder trial steps from D3a; intersection matrix from D3b (screenshots).
- Bridges connect at ground level at both ends (D3c).
- Picker images: the audit contact sheet exists and every building card follows the chosen style (D3d).
- Render-reference audit CSV shows no gaps for pickable buildings (D3e).
- No "Render this view" button in Design (D7).
- Export ZIP: open the DXF (correct position and scale), GeoJSON in QGIS (or validate with a GeoJSON parser), the GLB (scale), and the SVG/PDF plan (D8).
- Existing 3D buildings hide design objects behind them, from two viewpoints with a tower in front (D12).

### Present (Anderson)
- Capture frame overlay matches the on-screen view at 1366×768, 1440×900 and a phone size; aerial, oblique and street-level (P1, free capture).
- Image panel has no scrolling at 1440×900 and 1366×768; Street View pop-up has fewer steps (P3).
- Plan map legend is short, with no duplicates; renaming a label persists (P4).
- Free "Export current 3D view" is the first option (P5).
- Video: draw a route, drag a point, preview, scrub; instructions visible (V1).
- Share: invite editor and viewer, accept in separate browser profiles, editor edits, viewer can't, revoke one, presentation link labelled view-only (R1).
- Teammate banner appears in the other browser within 30 s (R1).
- Save a version, delete half the buildings, restore, then undo the restore; save-as-copy makes an independent project (R1).
- Planning report generates; overview numbers match the community; indicative value shows its method or "too few comparables";
  at least one flag each for use, height, setbacks, parking (or "not checked" with a link) and LAP; PDF button works (R2).
- Error messages stay up 10 s or until dismissed (X1). GPU tip appears when forced to low frame rate (X2).
- Help tour runs end to end with no missing targets, desktop and phone (H1).

## Report

Write `docs/jan2027/TEST-REPORT.md`: for each check, **pass / fail / blocked / needs Andrew**, with a screenshot name and one line of notes.
Fix failures before reporting where the fix belongs to an item already in your package. List anything else as a new row in `MASTER-CHANGES.md`.

## Phase 3 results

The production preview created and reopened both requested sites. Anderson saved eight boundary corners and then seven after removal, a custom collector, an arterial, two local streets, a Calgary alley, a tight path, a bridge with paths at both feet and a road bridge. The initial Anderson model placement, authored exports, saved report and PDF were verified. Beltline reopened its four-corner site and displayed live street, transit and land-use overlays.

| Student step | Result | Local evidence |
| --- | --- | --- |
| Create both sites and edit the boundary | Pass through Projects. T1 records HTTP 422 for a direct `/projects/new` visit. | `phase3-created-projects.json`, `phase3-anderson-seven-corners.jpg` |
| Use City context and import GIS | City controls and live overview pass. Imported and reopened a GeoJSON outline. Beltlineâ€™s Direct Control card opened on the map and CC-COR rules opened through the legend. The proposed study reopened with two rezoned parcels and a custom area. Transit-stop cards and broader district coverage remain. | `phase3-beltline-district-proof.json`, `phase3-beltline-gis-proof.json`, `phase3-beltline-study-proof.json` |
| Build a site and inspect its roads and bridges | Main street and bridge drawing pass. Additional model, park, detail, curved junction and bridge-variant trials remain. | `phase3-native-actions.json`, `phase3-anderson-bridge-east-landing.jpg` |
| Export in five formats | Pass in independent readers. Vendor desktop checks remain. | `phase3-d8-student-export.zip`, `phase3-d8-format-proof.json` |
| Share and save project versions | Editor accepted, guest stayed read-only, named version saved, independent copy opened. Final viewer/revoke and multi-model restore remain. | `phase3-beltline-sharing.json`, `phase3-beltline-copy.json` |
| Save a Planning report and print PDF | Anderson returned 201, exported HTML at 200 and printed six A4 pages. Value awaits Andrew. | `phase3-anderson-planning-report.jpg`, `phase3-anderson-planning-report.pdf` |
| Capture images and edit a video route | Four free PNGs matched the visible frame at 20 landmarks. A four-second free preview downloaded and played. Its Google context fails the authored-only export requirement. | `phase3-p1-landmark-check.json`, `phase3-anderson-short-video-proof.json` |
| Tour the workflow | All nine steps passed on desktop and phone. | `phase3-beltline-help-1366x768-H1.jpg`, `phase3-beltline-help-390x844-H1.jpg` |

See [the Phase 3 results and evidence](TEST-REPORT.md#phase-3-production-preview) for open subchecks, screenshot paths, console and HTTP findings.

### Student retest on December 9

The earlier table records the initial preview. The following checks used the combined January editor, a signed-in classroom account and saved project copies. Open the [student corrections and evidence](TEST-REPORT.md#december-9-student-corrections) for the latest result.

| Action | Browser result | Evidence |
| --- | --- | --- |
| Start a project from the direct link | The form opened, Cancel returned to Projects and New Project reopened it. | `t1-live-new-project.jpg` |
| Inspect two Census communities | Clicks opened different Census profiles for Downtown East Village and Downtown Commercial Core. Five whole communities loaded. | `site-edits-qa.json` |
| Read downtown land-use rules | CR20-C20/R20 opened in five dropdowns with source links for height, floor area, uses and parking. | `student-edits-review/04-land-use-dropdowns.jpg` |
| Assess Westbrook | The measured route was 70 m. Six properties intersected the site. Three zoning study areas reopened. Stop 7458 listed its three serving routes. | `artifacts/westbrook-student-2026-12-09/analysis/analysis-proof.json` and `zoning-and-site/zoning-site-proof.json` |
| Walk over the road bridge | One continuous walk crossed both ramps, the truss and the higher landing. All 232 sampled heights followed the footway. | `student-edits-review/13-raised-bridge-both-landings.jpg` and `cold-walk-232-samples.json` |
| Open six saved models | The three waterparks, the aquatic centre, the splash plaza and the bungalow reopened with detailed geometry. | `waterparks-cold-comparison.json` |
| Check foreground occlusion | Two named street viewpoints hid both parts of the test building, while a high view showed both. A separate source-scene check confirmed that the authored-only design excludes city tiles. | `d12-beltline-depth-browser.json` and `d12-beltline-visible-control.jpg` |
| Rotate, move and drag a house | Numeric rotation held the centre, translation matched both entered distances and dragging toward the fourplex preserved the heading. All three edits survived reopening. | `student-edits-review/exact-move-saved.jpg` and `student-edits-review/precision-cleanup-native.json` |
| Clean up and undo | The confirmation appeared before a write. After accepting, Versions contained one automatic backup. Undo restored the original map, with all 16 drawings present after reopening. | `student-edits-review/cleanup-confirmation.jpg` and `student-edits-review/cleanup-version-after-undo.jpg` |
| Change and copy ground surfaces | Replacing asphalt, switching it back, pasting and reopening all three asphalt drawings produced zero page errors. | `dec09-d5-proof.json` and `dec09-d5-asphalt-copy.jpg` |
| Import and reopen models | The GLB and single-file glTF uploaded, placed and reopened on Anderson. OBJ, FBX, Rhino and Collada had already passed the same workflow. | `d4-anderson-import-browser.json` and `d4-anderson-import-cold-reopened.jpg` |
| Open an official policy sheet on a throttled connection | Four MDP site tiles displayed together before the held overview. With the city already loaded the complete sheet took 0.899 s cold and 0.040 s warm. The separate cold city-streaming case took 14.311 s. | [Timing measurements](TEST-REPORT.md#policy-map-loading-on-anderson) |
| Edit a zoning corner on a phone | A trusted touch dragged the R-CG corner on the globe and in the 2D editor. Undo restored the original outlines after both edits. | `dec09-s8-touch.json` and `dec09-s8-phone-globe-corner.jpg` |
| Import projected survey data | A zipped NAD83 UTM 11N shapefile reopened on a Beltline copy with all four corners matching the independent source in WGS84. | `dec09-beltline-shapefile-coordinates.json` |
| Leave first-person Walk | A click at 940 × 620 and a touch tap at 390 × 844 reached the Exit Walk control and restored the previous design panel. | D3c in the [release table](PROGRESS.md#item-by-item-status) |
| Download authored files | Each of the five formats downloaded directly. The two-format and five-format ZIPs contained the requested files. | `student-edit-qa.json` |
| Compare render styles | The dialog opened with the loaded Render panel while offline. The original and saved Watercolour example appeared when connectivity returned. | `student-edits-review/02-render-style-comparison.jpg` |
| Restore drawings and revoke a viewer | A Westbrook copy restored two removed buildings, undid the restore and restored both again. A revoked viewer received HTTP 403 in a second browser session. | `westbrook-restore-roundtrip.json` and `westbrook-viewer-revocation.json` |
| Review the flight | The four-second authored flight played and scrubbed in Chrome. All five positions on a lower route displayed the full models after the loading fix. | [Flight original and receipts](https://drive.google.com/drive/folders/1_0JhoJAyGfbHPcsdJkEJbRv6pl4qx82n) |
