# Progress log — January 2027 release

Codex appends one entry per working session, newest at the bottom. A new session reads this file first and continues from "Next".

Entry format:

```
## YYYY-MM-DD HH:MM — <phase> — <branch>
Done: <items, commit hashes>
Checks: <commands run and results>
Blocked / needs Andrew: <items and why>
Next: <the exact next step>
```

## 2026-12-08 — Phase 0 — claude/jan2027-release (Claude, cloud)
Done: merged catalogue-reconciliation-local-trial (5026597e), proposed-Lux-local-trial (a5574836), claude/tender-albattani-fsnp50 (0c6e701c);
added docs/jan2027 (release plan, master list, packages, approvals, test plan).
Checks: npm run type-check passed. Vitest on merge-affected areas: 431 passed, 15 failed, all needing hydrated LFS GLBs.
vite build stops at "Recovered details are not hydrated" (no LFS in the cloud checkout).
Blocked / needs Andrew: nothing yet.
Next: Phase 1 on a hydrated desktop checkout. Follow MERGE-ORDER step 5, then the Phase 1 test pass in TEST-PLAN.md.

## 2026-12-08 16:30 — Phase 0 (Claude items) — claude/jan2027-quickwins → claude/jan2027-release (Claude, cloud)
Done: D7 Design render button removed, tour retargeted to Present (ea542717); X1 readable error toasts (330aab13);
D3 TAC street classes with a new Freeways group and grouped tiles (fa06b1d4); D3c source research (docs/jan2027/research).
Checks: npm run type-check passes. Vitest: OnboardingTour + projects (45/45), readableToasts (2/2), pickPlace + calgaryCatalogue
+ streetManual (1,458 passed, 3 failed). The 3 failures also fail on their own source branches, before any merge. Logged as M2b.
Blocked / needs Andrew: nothing new.
Next: Phase 1 on a hydrated desktop checkout (MERGE-ORDER step 5, including M2b), then the Phase 1 test pass in TEST-PLAN.md.
Browser-check D3, D7 and X1 during the Phase 1 pass.

## 2026-12-08 22:00 — Phase 0 (Claude items, batch 2) — claude/jan2027-batch2 → claude/jan2027-release (Claude, cloud)
Done: D8 export ZIP: DXF, GeoJSON, SVG (5ca6a394); D10 path vertex spacing (6005fd6b); D5 unassigned ground surfaces (7badbfda);
R1 versions backend with migration 034 (bdc67777) and Versions panel, save as copy and teammate notice (63ef0a41);
lint fix for the Lux benchmark script (ddd4baca); R2 overview ratios (6f80b94d); S1 Site menu order (9aebc19b).
Checks: npm run type-check passes; npm run lint passes (whole project). Vitest: projectExport 14/14, pickPlace streetPlacement 68/68,
unassignedSurface, projectVersions 9/9, studentReports 22/22, publicData + policyPlans + projects + referenceLayers 249/249,
SiteMenuSections 3/3. Pytest: test_project_versions 7/7, student report suites 61/61. No PostGIS here: migration 034 is untested
against a real database.
Blocked / needs Andrew: nothing new.
Next: Phase 1 on a hydrated desktop checkout. Run `alembic upgrade head` (034), then browser-check D5, D8, D10, R1 (two browsers,
same project) and S1 along with D3, D7 and X1.

## 2026-12-08 23:30 — Phase 0 (Claude items, batch 2 continued) — claude/jan2027-batch2 → claude/jan2027-release (Claude, cloud)
Done: R1 version cap drops oldest automatic backup (2f79021b); D11 safe Map cleanup (0727bb09); X2 slow-GPU tip (71ad37ff);
D9 moves keep rotation + move by exact distance (e2149b3b); S5 community density (d0fdb703); S6 permit status colours and
stacking (45907887); P4 legend dedup (8610b25c). S4 marked done with S1.
Checks: npm run type-check and npm run lint pass. Vitest: pickPlace 1,422 passed / 3 failed (the known M2b three only);
publicData + referenceLayers 162/162; MapCleanupControls 5/5; gpuAdvice 9/9; ZoneLegend 2/2; ReshapePanel 16/16.
Pytest: test_project_versions 9/9. Building-permit status field `statuscurrent` checked on the portal's column list; its values
were not visible there, so S6 asks Codex to CHECK them live.
Blocked / needs Andrew: nothing new.
Next: Phase 1 on a hydrated desktop checkout (MERGE-ORDER step 5, `alembic upgrade head`), then browser-check every item marked
done or part done by Claude in MASTER-CHANGES.md before starting the remaining packages.

## 2026-12-09 01:30 UTC — Phase 0 (Claude items, batch 3) — claude/jan2027-batch2 → claude/jan2027-release (Claude, cloud)
Done: S12 GIS import in Site Context + S8 rename to Land Use Map Studio (ec589568); S11 remove a boundary corner (see MASTER-CHANGES);
S7 District rules card (5eb615c8); D4 glTF and Collada import (9961f248); R1 daily/pre-delete automatic versions and plain
conflict message (6052fe3c).
CHECK results: Bylaw 1P2007 still in force on 2026-12-08; low-density districts reinstated 4 Aug 2026 (Bylaw 9P2026); R-CG rear-yard
change (Bylaw 25P2026). Reference import formats confirmed in backend/app/services/reference_import.py.
Checks: type-check and lint pass; touched Vitest suites pass (zoningCatalogue 42, referenceLayers + projects 177+, projectVersions 11,
model import 9, corner removal 3, StudioControls 6).
Blocked / needs Andrew: S11 opacity — surface the existing project-level slider, or add a Design-only one (see MASTER-CHANGES S11).
Next: Phase 1 on the hydrated desktop checkout, then browser-check every Claude item before starting remaining packages.

## 2026-12-09 02:10 UTC — Phase 0 (Claude items, batch 4) — claude/jan2027-batch2 → claude/jan2027-release (Claude, cloud)
Done: S11 opacity closed as no action (Andrew); S3 Street types layer (4b02693e); S9 server gzip + immutable policy-map cache (fb13ffa0)
and Policy-open prefetch (2bd46b9c). R2 value-method finding recorded (assessment data has no floor area; Andrew to choose).
CHECK results: City road classification page describes six classes (used verbatim in meaning, paraphrased); assessment dataset
4ur7-wsgc columns listed; policy-map .webp tiles are LFS, GeoJSON is not.
Checks: nginx -t passes; gzip measured on real files (5A 6.79 → 1.70 MB). type-check and lint pass; touched suites pass.
Blocked / needs Andrew: R2 value method (a or b in MASTER-CHANGES).
Next: unchanged — Phase 1 on the hydrated checkout.

## 2026-12-09 03:40 UTC — Phase 0 (Claude items, batch 5) — claude/jan2027-batch2 → claude/jan2027-release (Claude, cloud)
Done: D2 bylaw-term building labels (ab4182fe), awaiting Andrew's wording (APPROVALS #8). Recorded: R2 use/height/LAP flags already
exist as client comparisons; parking CHECK result; R2 value decision added as APPROVALS #15.
Checks: pickPlace + calgaryCatalogue + projects + onboarding 1,497 passed / 3 failed (the known M2b three); type-check and lint pass.
Blocked / needs Andrew: APPROVALS #8 (D2 wording) and #15 (R2 value method).

## 2026-12-09 05:40 UTC — LAP coverage CHECK (Claude, cloud)
The City's "Completed plans" page lists 8 local area plans; all 8 are bundled (Chinook, East Calgary International Avenue, Heritage,
North Hill, Riley, South Shaganappi, West Elbow, Westbrook), plus the Beltline ARP Parts 1 and 2. In progress, not approved: South Bow,
Carburn, South McKnight (launched 2026). Pending: Limited Scale Policy amendments to six bundled LAPs (North Hill, South Shaganappi,
Riley, Chinook, West Elbow, East Calgary), public hearing 9 Nov 2026, outcome not confirmed. If approved, those plans' bundled editions
predate it: Codex to CHECK and update edition text and policy summaries (map designations are unchanged by these policies).


## 2026-12-09 08:15 — Phase 1 checkpoint — codex/jan2027-release

### Verified integration changes

- M2 `6d36ab30773ee31b1d60935ff269f7b73c0f3661`. Restored and checked Git LFS assets, regenerated the manifest and verified all 4,659 runtime records as hydrated. Excluded the development-only native park registry from the production inventory. Catalogue delivery passed 127 tests and promotion preflight verified 90 hydrated buildings.
- M2b `9e8179aff8e60714174a70a08c2ba73b07f881f9`. All 49 picker and entrance tests passed. Legacy streets reserve their original saved outline. The picker test includes the 16 development-only homes against the exact set of curated heroes.
- S7 `1ddcb1103949ab123d27e4cf99d9df7bdf6aa953`. Checked 20 built-form rules against 1P2007 and corrected three conditional summaries. The 17 districts and 84 rules remain. All 46 zoning-catalogue tests passed.
- D3b `807da2490e3a0615be4c347c5ba94992c0ef0c4c`. The tender merge admitted grade-separated high-speed rail into the flat road junction catalogue. The exclusion aligns with existing backend admission. The native route remains drawable. All 86 focused junction, rail and placement tests passed.
- R2 `77fc30a4832de960f6dcafc64e00338367c0f694`. The genuine production preview request returned HTTP 422 at `park_access_snapshot.sources` because an optional snapshot contained no saved sources. The local browser sent the repaired request successfully and received 22 metrics. A subsequent request from the editor after saving a boundary also returned 201 and measured 1,719.04 m². The 24 frontend report tests passed.

### Environment and checks

- The isolated PostGIS database migrated through `029_student_reports` to `034_project_versions`. Both the `student_planning_reports` and `project_versions` tables exist. Frontend `npm ci`, type-check and lint passed. The local startup audit passed 722 distinct asset dependencies.
- The source checkout used hard links to 28,581 LFS cache objects to fit on the local disk. The catalogue and validation archive members were materialized from the pinned seed. Git reports hydrated asset paths as locally modified in this checkout. The focused release commits contain source changes and documentation. Browser evidence is in ignored `artifacts/jan2027-test/`.
- A production build succeeded with one Terser worker and a local linked public tree. Budget remains red at 9,781.6 KiB JS against 8,544.0 KiB and 195.5 KiB CSS against 192.0 KiB. Initial JS and largest chunk were within their limits. The new section PDF dependency contributes about 756 KiB of JS across jsPDF and its support chunks. Further payload savings are needed. Preview served Rhino's 2,545,991-byte WASM with `application/wasm`.
- The first Windows backend run showed 3,437 passed, 76 skipped and 30 failed. The later hydrated subset passed 177 tests with one skip, including the model-byte failures. The three spreadsheet tests that Windows application control blocked passed in the local Linux image. Full post-fix frontend and hydrated backend reruns were in progress at this checkpoint.
- Tender added one entry in the protected `frontend/src/data/archetypeShadeMap.ts` in merge `0c6e701c4`. The January Codex commits introduce zero changes to that file.

### Browser findings and remaining work

The editor accepted a real invitation in a separate local Chromium profile and saved a five-corner boundary. Named version save, restore and daily and pre-restore backups worked. The owner's teammate alert appeared after the 31.5-second observation window. The current hook waits for two 25-second polls. Presentation link wording, the 30-second acceptance retest and save-as-copy remain.

Site menu order, Calgary Transit placement, the Land Use Map Studio name and GIS entry were observed on localhost. The system displayed the slower-graphics tip once under Chromium software rendering. Further browser items are tracked in `TEST-REPORT.md`. The 3D context fetch returned 503 on the isolated fixture. No paid AI job was started. The fixture was a downtown collaboration project, with the true Anderson and Beltline classroom projects still due.

Next: continue the pending Phase 1 browser checks and collect the full-suite results. After the Phase 1 checkpoint, start the package branches with the Planning Report PDF and flag work. Keep the bundle budget as a merge gate.

## 2026-12-09 — Phase 2 — Council follow-up

The 9–16 November hearing enacted all six Limited Scale amendments on 16 November. The six plan summaries and original map snapshot labels passed in Chromium. The proposed R-CG cut to 60 units/ha was defeated in July. Section 529 still specifies 75 units/ha. `TEST-REPORT.md` records the City and Council sources.

## 2026-12-09 — Phase 2 Present checkpoint

- R2 `6305f87c71fe14c3fca2892fc896e79092ceb901`. The saved report opened native Chromium print and the export endpoint returned HTTP 200. Inspected the four A4 proof pages. The HTML download remains available. All 25 report tests and type-check passed. The richer report fixture, bylaw flags and approval #15 remain.
- P1. The original Image panel covered 44.5% of a 1366 × 704 canvas while the free capture included its full width and height. The docked panel showed zero overlap with same-size free captures at three viewport sizes. Two desktop aerial tests passed. The narrow oblique case exported 390 × 405, matching the drawing buffer. A street-level attempt reached Direct 3D and returned “No visible compiled 3D proposal” on the bench-only fixture. Recheck street level and the 1% edge tolerance with an authored class project. Free source captures and the Chromium PDF proof are in ignored `artifacts/jan2027-test/`. No paid call was made.
- Full frontend run at the Phase 1 checkpoint finished with 4,924 passes and five failures. Three were test timeouts. The remaining failures cover the generated foundation landing support and the tram platform showcase. The hydrated Linux backend rerun reached failures in the first third and remains unresolved. The bundle budget is still a package merge gate.

## 2026-12-09 — Phase 2 — Site and Design integration

The Site checkpoint completed type-check and lint, with 4,949 frontend tests passing and two inherited failures. The Site and Design integration `b10db33f4` passed type-check and lint and all 4,970 frontend tests. That integration includes fixes for both the tram platform and landing support regressions. The native hydrated backend run passed 3,467 tests with 76 skipped. Both migrations had already run on the scratch database.

The browser downloaded the authored Design ZIP. Independent readers verified the DXF, GeoJSON, scaled SVG/PDF and GLB. Production browser import reached all six formats and the Rhino WASM returned the correct MIME type. The detailed record of format placement, export limits and remaining vendor-tool checks is in each item's master row.

Present's native layout check fitted the Image controls and one local fixture result at 1440×900 and 1366×768. Street View opened from Walk with More options collapsed. The Plan map saved and reopened a hidden custom label before the scratch edit was restored. These checks made no paid calls.

GitHub has the Site and Design checkpoint on `codex/jan2027-release`. The published candidate, final build and class-project walkthroughs require later checks.

## 2026-12-09 — Phase 3 acceptance and release handoff

The January UBST 451 candidate is on `codex/jan2027-release`, based on `939e3bfe4` from `origin/claude/jan2027-release`. Anderson and Beltline were created in the production preview through Projects → New Project. The following table records the local results. Classroom acceptance on the Lux host is still open.

The initial Phase 3 verification ran at `4ba9df388`. The December 9 student corrections and their test results appear below. The three package branches and the release branch are available on [GitHub](https://github.com/aasedor/CityPrompt/branches). Use the [Phase 3 test evidence](TEST-REPORT.md#phase-3-production-preview), [student walkthrough](TEST-PLAN.md#phase-3-results) and [Lux draft](LUX-RELEASE-NOTE-DRAFT.md) for the acceptance record.

### Checks on the earlier Phase 3 checkpoint

- `npm run type-check`, `npm run lint`, `npx vitest run` (4,985 tests across 559 files), `npm run check-budget`, production build and native backend `pytest` (3,470 passed, 76 skipped) passed. Bundle sizes in KiB were JS 8,532.0 / 8,544.0, initial JS 472.1 / 600, largest chunk 2,666.3 / 3,584, and CSS 186.5 / 192.
- Hydrated catalogue delivery passed all 127 tests, promotion preflight checked 90 buildings, and the runtime manifest verified 4,659 file records. Scratch PostGIS confirmed `029_student_reports` and current head `034_project_versions`.
- The Windows build used one Terser worker and linked the verified public asset tree for preview to fit available disk space. The hosted build still needs to run with hydrated LFS, compiled starter assets, workers and the Model Library on that host.
- Anderson saved a seven-vertex boundary, custom roads and section, two junctions, a tight walking route, paths to both footbridge landings, a steel road bridge and three initial buildings. The authored ZIP carried five formats. Beltline saved a four-corner boundary, loaded live City overlays and reopened a one-feature GeoJSON reference imported in Site. The signed-in Beltline Help tour completed all nine steps on desktop and phone.

### Current verification

At the December 9 overnight checkpoint, the production bundle passed all four size limits. Initial JS measured 472.0 KiB of 600, total JS 8,540.9 KiB of 8,544, the largest chunk 2,669.8 KiB of 3,584, and CSS 186.7 KiB of 192. Chrome loaded the compiled editor, 53 model-file URLs and the saved style comparison, with Sunburst selected and zero page errors. All 4,659 runtime records were verified against hydrated files. Catalogue delivery passed 131 checks and promotion checked 90 hydrated buildings. The native backend suite passed 3,490 tests with 76 skipped. The latest full frontend suite remains open. It was paused after several timing failures and a quantitative report assertion. The earlier complete frontend run passed 5,029 tests across 564 files.

Rosscarrock Exchange Gardens is saved on a 1.37-hectare study boundary at Westbrook Station. Seven detailed buildings, two parks, six street and path drawings, 32 trees, 12 benches and six other fixtures reopened. All 19 reported quantities matched the printed PDF. The student export saved to Windows Downloads and its GLB contained all 74 authored objects. The five Sunburst viewpoints used 680 CityPrompt image credits. Each illustration has its exact 3D source and a review flag. The separate Westbrook Street View trial used 106 credits. Current source work includes a report fix for repeated common policy passages and a regression test for overlapping map labels. Neither is part of this integration checkpoint. Andrew's render review folder holds the Rosscarrock project files and the separate Westbrook Street View trial.

### Item-by-item status

| Item | Status | Source commit(s) | Verification and remaining work |
| --- | --- | --- | --- |
| M1 · Integration | Pass | `939e3bfe4`, `0c6e701c4` | Verified inherited catalogue, Lux and tender history. Package and integrated branch checks recorded below. |
| M2 · Hydration and bundle | Release gate open | `6d36ab307`, `4ba9df388` | The local database, Redis, storage, image worker and reference worker passed readiness. The frozen starter preflight matched 31 of 48 dependencies and one of nine picker bindings. See [current verification](#current-verification). |
| M2b · Merge regressions | Pass | `9e8179aff`, `73f4f8093` | Verified the 16 dev picker heroes, legacy entrance clearance and landing support contact with focused coverage and full Vitest. |
| M3 · Old branches | Andrew | `3a052ec13` | Compared `ed1efef92` with the later opt-in implementation. See approvals #4–5. |
| M4 · Lux release process | Draft ready | `1bd651563`, `870b0bbb1` | Verified repo commands and local smoke checks. Lux needs its own preview and release-process sign-off. |
| S1 · Site menu | Pass | `9aebc19b` | Confirmed the group order in the Site step and Layers drawer. |
| S2 · Street names | Pass | `939e3bfe4` | Kept the inherited layer and enabled it on the saved Beltline block with live Street types. |
| S3 · Street types | Pass in local preview | `4b02693e`, `2d1ab00e7` | 10 AV SW opened Urban Boulevard / B. Three City extracts had zero blank classes. The City service publishes B/FT/null without a code domain. |
| S4 · Calgary Transit | Full route and nearby overview pass | `83afd4387`, `d40579b70` | All 261 published routes are selectable. With the citywide overview off, 304 MAX Yellow retained all 10 paths, including the Woodpark turnaround, and the Red Line retained all five. The 89° image showed route ink on 165/165 positions along 6 Avenue SW, up from 161/165. At 38°, foreground buildings hid the line. All routes restored the 32 nearby routes on 800 Macleod. Beltline’s 1 km overview has 33 routes and 180 stops. Westbrook stop 7458 listed routes 2, 26 and 698. |
| S5 · Demographics | Browser pass | `ca3d2c03c`, `ae3932c37` | Two map clicks opened distinct 2021 City census profiles. Downtown East Village showed 3,140 people and Downtown Commercial Core showed 8,225. Five nearby communities were available. |
| S5b · Community polygons | Browser pass | `ca3d2c03c`, `ae3932c37` | The 250 m search chooses nearby communities. The map displays each full boundary with its interior holes and islands. The map and keyboard-accessible list open the same record. On the December 9 downtown copy, two neighbouring communities shared 485 boundary segments. The overhead screenshot showed fill at 556/557 sampled interior positions in Commercial Core and 854/856 in East Village. The map and list changed the selected profile. Switching the layer off and on cleared the old selection. See `site-selection-proof/browser.json` and `pixel-observations.json`. |
| S6 · Permit status | Pass | `45907887`, `cb7b91b43` | Checked City status/dates, 74 mapped points in the bounded browser result and 30 focused tests. |
| S6b · Assessment outlines | Pass locally | `f2b0e16d3` | Live assessment outlines and 40 focused checks used the ground datum. Light parcel fill remains optional. |
| S6c · Suburban growth layer | Pass | `49f3c8274` | Reproduced City HTTP 403 and confirmed the retired option sends no request. Other City Data entries still load. |
| S7 · District cards and plans | Browser pass for reported districts | `f783a1424`, `702a23337` | Restored five dropdowns, five district guides and 2,708 Direct Control lookups. CR20-C20/R20 opens the sourced base FAR of 3.0, conditional incentive ceiling of 20.0 and district height rules. Rosscarrock’s compact DC128D2014SITE3 label now opens the City’s 128D2014 PDF. The separate district index covers 17 districts. A complete legal audit of every rule remains open. The map selected the CC-ET parcel, the zone list selected CR20-C20/R20, and both actions showed the corresponding highlighted district in the signed browser. |
| S8 · Land Use Map Studio | Mixed study passes | `44f118075`, `1911d2d80` | Beltline saved and reopened two rezoned City areas and a custom civic area. The selector now keeps new zoning choices independent of the selected area. A 390 × 844 touch drag reshaped the first R-CG corner on the globe and in the 2D editor. Undo restored the three original outlines after each gesture. |
| S9 · Policy maps and speed | Printed maps and route selection pass. Cold loading during city downloads remains slow | `27a96ba89`, `feb873471` | All 20 sheets open in printed-map style. Buildings hid the ground-following sheet in oblique view, and a map click selected Skeletal Light Rail Transit. With the city already loaded, all four site tiles appeared together in 0.899 s cold and 0.040 s warm. With city streaming, cold measured 14.311 s and warm 0.032 s. Lux-host timings remain open. |
| S10 · More City maps | Source review complete | `820dd2690` | Twenty spatial requests tested seven City sources against Beltline and Anderson. Three candidate sources had geometry at both sites. Andrew selects any additions. See the source review for coverage and licence. |
| S11 · Boundary editing | Pass | `8f4001c3` | Removed a corner on Anderson, persisted seven vertices and reopened. Andrew closed the opacity question. |
| S12 · GIS import | Both file types pass | `ec589568` | Imported a WGS84 GeoJSON polygon and a zipped NAD83 UTM 11N Shapefile on Beltline. Both saved at HTTP 201 and reopened at HTTP 200. All four reprojected Shapefile corners matched their source. |
| D1 · Catalogue promotion | Geometry recovered; approvals pending | `66ff985e6`, `508bc3d0b`, `346b2cd78` | All eight requested GLBs matched their reviewed hashes after Git LFS readback. Four packages pass the student-trial preflight. Four need independent-review evidence. Silo Cluster remains excluded. All 105 regular building choices resolve locally. All three private waterparks reopened with their detailed models on a saved local project. On a separate four-building plan the normal placement request loaded Bath Stone Grand’s 8,594,664-byte published GLB and kept Image and free Video available after reloading. |
| D2 · Building categories | Browser and search checks pass | `5e07c7ab2`, `8e31e1c3c` | School search found all three school designs. Water parks and spray parks resolved in Buildings and Parks. The Crystal Brewhouse now matches the discretionary use in CC-X and the two other tested districts. The campus match uses the defined post-secondary use name. All 34 zoning tests passed. The confirmed discretionary references are CC-X §1164(3), CC-COR §1181(3) and C-C1 §740(3) for Brewery, Winery and Distillery, and CR20-C20/R20 §1307(3) for the campus. These checks verify the catalogue matches. |
| D3 · TAC street classes | Card labels tested | `80a75606e` | TAC class and comparable Calgary type appear on each street card. The collector, industrial local, alley, BRT and skeletal labels passed in 69 card, guide and category tests. |
| D3a · Street cross-sections | Pass locally | `f3f5485d1` | Saved an edited 20 m collector with 3.05 m lane, 3.65 m planted boulevard, Oak and a bench. Verified the A3 PDF and 26 street-kit GLBs. |
| D3b · Junctions | Four street pairings saved in the compiled editor | `807da2490`, `a6740d5a7` | Eight drawn roads produced four saved versions on an Anderson copy. A curved 16/23 m local-to-collector T and a 16/16 m local crossing measured 45.1°. A 30/23 m arterial-to-collector T and a 36/36 m protected-cycle crossing measured 90°. The original 16 drawings kept their geometry and properties. Collector settings opened. Curb-corner editing and reopening legacy settings, furniture clearance, seams and marking alignment still need hands-on checks. See `student-edits-review/anderson-junction-matrix.json`. |
| D3c · Bridge approaches | Road-bridge access tested | `f4afbf0bd`, `b7bce5bce` | The steel truss and stone arch support approaches at both ends with cycle and pedestrian bands. The student editor saved a 5.0 m truss deck at a 4.9 m raised bank and reopened both values. The motor street and upper sidewalk each met their intended landing. A continuous 121.924 m first-person crossing recorded 232 matching sidewalk heights across both ramps and the deck. The Walk exit also restored the previous design panel on a 940 × 620 mouse viewport and a 390 × 844 touch viewport. Rail criteria and the V-bridge design still require a decision. |
| D3d · Picker imagery | Andrew | `212f298bd`, `efba9f393` | 110 image URLs returned HTTP 200 and matched hydrated bytes. Compare the three styles in approval #9. |
| D3e · Render references | Andrew | `212f298bd`, `efba9f393` | 107 verified nominations. Three exact published references need the routing decision in #10. |
| D4 · Building import | All six formats placed and reopened | `8f2ed93ad`, `444123abb` | On an Anderson copy, both the GLB and embedded glTF uploaded and placed at HTTP 201, then reopened in a new browser session. Both retained their measured 6 × 9 × 9 m geometry, orientation and two materials. OBJ, FBX, Collada and Rhino had already passed placement and reopening. Rhino WASM served as `application/wasm`. PLY/LAS awaits decision #14. |
| D5 · Ground surfaces | Browser pass | `da4dec7f8`, `c9e27656c` | An Anderson replay changed an asphalt surface to gravel and back, then copied it through the project clipboard. The offset copy saved at HTTP 201. All three asphalt surfaces reopened at HTTP 200. Changing projects disposed of the globe without a page error. The optional custom-texture upload is deferred. |
| D6 · People and wildlife | Andrew | `65d71db69` | Traced the shared landscape identity and existing people action. Figure treatment and same-camera samples await #12. |
| D7 · Design render entry | Pass | `ea542717` | Design showed authoring tools and Present held Image, verified on Anderson. |
| D8 · Authored exports | Five formats and Windows Downloads pass | `0b2518e29`, `f167e1473` | Anderson downloaded DXF, GeoJSON, scaled SVG, PDF and GLB individually, plus selected ZIPs. Installed Chrome saved Archie Town’s DXF and two-format ZIP in Windows Downloads. Independent readers confirmed five closed DXF features, five GeoJSON polygons and valid archive checksums. AutoCAD, Rhino, Illustrator and QGIS desktop checks remain open. |
| D9 · Exact positions and rotation | Browser pass | `e2149b3b`, `e7b4c67a7` | A numeric rotation once moved the Anderson cottage 1.245 m toward a sidewalk. The corrected editor rotated it to −179° around its centre, moved it 8.1 m west and 47.7 m south, and kept its heading during a drag toward a neighbouring fourplex. The change survived reopening. All 44 focused checks passed. |
| D10 · Tight path curves | Pass | `6005fd6b` | Native five-click walking curve saved with 11 centreline vertices. |
| D11 · Map cleanup and undo | Browser pass | `77dbdc1af`, `38f6717aa` | The editor asked for confirmation before hiding a 4 × 4 × 3 m fragment. It saved one automatic Before map cleanup version, hid the fragment and restored the original empty removal list after Undo. All 16 drawings remained after reopening. Both focused suites passed 52 checks. |
| D12 · Foreground occlusion | Two real downtown views pass | `9d925a6d9` | A high control showed a two-part building on a Beltline copy. Foreground buildings on 5 Street SW and 13 Avenue SW completely occluded both parts in the live globe. Present now uses the same city geometry and depth ordering as the editor. The original tester cameras are unavailable. |
| D13 · Calgary landmarks | Andrew | `aa7102c8e` | Priorities requested in #17. |
| P1 · Capture framing | Free camera checks pass | `f23d85652`, `801d94992` | Four native frames across three screen sizes matched the live drawing buffer. The restored capture uses the live camera, proposal and city. The blue-background regression has a pixel-coverage test. Provider framing and slower physical laptops remain unverified. |
| P2 · Park and street references | Andrew | `a91f37fc4`, `800edc198` | Three paired scenes specified and free sources checked. Approval #13 covers the Gemini comparison and release choice. |
| P3 · Image and Street View panels | Both panels checked in Chrome. Paid Street View returned a separate AI original for review. | `dfe24c97c`, `0374d1b13`, `7622564c8` | Both panels show the model selector above the style families. A new project starts with GPT Image 2.6 Sunburst. Students can inspect 25 saved examples and their 3D sources. On Westbrook, one 106-credit render preserved the street and gabled homes. Automatic image registration failed, and CityPrompt saved the AI original alongside the clean fallback. See Andrew's render review folder for the Westbrook Street View originals and screenshots. |
| P4 · Plan map legend | Pass | `3fed22c92` | Verified categories, persisted custom label and hide setting, and Back to 3D in native browser. |
| P5 · Free-first and class credits | UI pass, policy Andrew | `64ebf0997` | Free PNG first. Current limit 1,000 CityPrompt credits per account per seven days. Approval #3 sets classroom policy. |
| V1 · Free route and paid video | Authored flight delivered, lower route retested | `f23d85652`, `801d94992` | The native camera followed three student-set points across 52.7 m. All 96 H.264 frames decoded, and the 1280 × 720 original played and scrubbed in Chrome. After the capture fix, three detailed models appeared following a 13.77 s held download. All five camera positions on the lower 41.81 m route passed without encoding another clip. The paid service produced no original. |
| R1 · Sharing and versions | Core sharing and backups verified | `38f6717aa`, `3c5117500` | Editor invitation, read-only link, named restore, automatic backup and independent copy verified. The server now commits version writes before acknowledging them. A second browser accepted a Westbrook viewer invitation, then received HTTP 403 after revocation. Restoring two removed buildings returned to 12 drawings. Undo returned to 10 and a final restore returned to 12. |
| R2 · Planning report and PDF | Editor and printed quantities pass. Value awaits Andrew. | `6305f87c7`, `4143e184e`, `2a03b4319` | Archie Town’s four-building copy saved at HTTP 201. All 19 editor rows matched the five-page PDF, including 35,704.32 m² estimated floor area, FAR 1.33 and 159–231 homes. Andrew’s original saved report retained its original analysis. Measured setbacks and parking remain open, as does indicative value decision #15. |
| H1 · Student Help | Pass | `99595f48a` | All nine tour steps completed in signed-in Beltline at 1366 × 768 and 390 × 844. Two project-page tests also passed. |
| X1 · Error notices | Lost-response save confirmed in Chrome | `06aed24e3`, `34a5191db` | Held one real successful save response for 19.036 s. A single recovery read confirmed the 1.30 m edit and the editor displayed Drawings saved. The next normal edit restored 1.34 m without a reload. All 52 drawing and history tests passed. |
| X2 · Graphics help | Part verified | `71ad37ff`, `a6bb67f96` | Software-rendering notice and Economy advice verified. The software-rendered scene measured 2 fps. Physical integrated-GPU check open. |
| X3 · Lux handoff | Draft ready | `1bd651563`, `870b0bbb1` | Handoff covers LFS, migrations, seed, WASM, gzip, host revision and readiness. External preview verification is pending. |
| T1 · Direct new project URL | Browser pass | `f4abd32c2` | A signed-in visit to the direct New Project URL opened the creation form. Cancel, reopen from Projects and direct navigation were verified. |


### Decisions for Andrew

Record decisions in [APPROVALS.md](APPROVALS.md). Item #8 and S11 opacity are already decided.

1. Paid video on or off for January students? If on, what per-student cap?
2. Which video control fails, on which device, and at what step?
3. Should allowances be per student or per group, and how many CityPrompt render credits should each get every week?
4. Include `claude/building-resize-pilot`?
5. Keep the five-building, `claude-details-live` and `street-view-live` branches, or which should be considered for later deletion?
6. Is the implemented Land Use Map Studio control list right for January, and should splitting an area be included?
7. Should Site Assessment be last in City Data?
8. Already decided. Use **Industrial, Utilities & Transit** for the category and retain the works depot and brewery in their current groups.
9. Use exact variant front views, classroom hero renders, or the current mix for the January picker?
10. Use the three verified exact references for Terraced Science Centre, Passage Tower and Folded-Roof Market Hall, or hide those variants until references are resolved?
11. Show the extra Lux at-grade street types to students?
12. Use placed people and wildlife as position-specific render guides, or hide their Add details categories for January?
13. Approve six Gemini park and street comparisons at a USD 1.00 cap? After comparing them, add those references or keep building references only?
14. Should PLY/LAS import be a later Lux site-context feature?
15. Compare nearby assessed property value per m² of parcel land for matching proposed districts, with a comparable-count threshold, or omit the indicative value estimate?
16. Approve two OpenAI GPT Image 2.6 Flare and two Gemini Nano Banana 2.1 images for framing checks, at a USD 1.50 combined cap?
17. Which Calgary buildings, public art and local icons should be prepared first?

- **D1** Andrew approves each exact revision after a student trial. The independent reviewer must complete four records. Eight GLBs now match the reviews in LFS. Two additional older models match the seed, and Silo Cluster remains excluded. See the [catalogue decision register](APPROVALS.md#catalogue-approvals-d1).
- **D3c** What are the approach-street classifications for each road bridge, and which revision and clause of Calgary Transit’s LRT Design Guidelines Manual govern the rail approaches? Which step-free route should be developed for the stair bridges, including the V bridge’s inward doors? [Bridge research](research/D3C-BRIDGE-RAMP-RULES.md)
- **M4 / X3** Who owns the tag and preview verification on each side, and will Lux use the approved tag and smoke-test workflow in the draft? [Lux release process](LUX-RELEASE-PROCESS.md)

### Open release and test issues

- **Hosting** The classroom-mode local API returns 503 on `/ready`. Database, Redis, object storage and both worker checks pass. The frozen starter package differs from the currently served assets and picker. Lux needs an authorized matching starter roster, verified bindings, WASM/gzip checks and a green hosted readiness check.
- **Beltline** Finish broader downtown district coverage and a repeated teammate edit on this project. The stop card, viewer revocation and multi-model restore passed on Westbrook. The phone study-corner drag and Undo passed on the original Beltline study. An earlier two-account project confirmed drawing changes and backup recovery.
- **Anderson** Finish the full building category, park, add-details and import roster, close visual junction checks for seams, markings and furniture clearance, saved and legacy curb settings, the remaining non-road bridge variants and the original tester camera views for occlusion. Exact movement, cleanup and Undo, and the post-fix asphalt replay all passed on Anderson copies. Vendor CAD/GIS apps and a physical integrated-GPU laptop were unavailable. Site tools and exports were exercised in real saved projects and independent readers as noted above.
- **Present** Present uses the live editor for image and video capture. The earlier Anderson playback and route checks are retained as historical evidence. The tighter route now passes at all five camera positions with the three detailed models present. Hardware timing and paid provider fidelity remain open.
- **Report** The indicative value method and measured setback/parking conclusions remain open. With the city already visible, the local policy sheet met all three timing targets. Its cold display while the city streamed took 14.311 s and remains above target. Lux-host timings remain open. T1 now passes the direct-link browser check.

### Earlier paid-test estimates

The estimates below predate the limit of three paid uses. They describe possible experiments and carry no additional spending authorization.

| Item | Paid images | Estimated USD | Proposed cap |
| --- | ---: | ---: | ---: |
| P1 · Two matched camera angles with each provider | 4 (2 OpenAI, 2 Gemini) | 0.20–0.45 | 1.50 |
| P2 · Three matched park and street pairs | 6 (Gemini Nano Banana 2.1) | 0.26–0.45 | 1.00 |

The initial Phase 3 test used free capture. A later Omni submission received HTTP 403 and produced no job, original or usage receipt. Andrew subsequently authorized a Street View trial and five Sunburst images of the new community. Westbrook used 106 CityPrompt image credits. Its provider receipt did not include a dollar amount. The estimates above concern separate, unapproved experiments. D6 uses free same-camera sources. Prices were estimated from the provider pages. [OpenAI GPT Image 2.6 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare), [Gemini Nano Banana 2.1](https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-2.1)

The cumulative audit found 19 unique test PNGs and 12 MP4 files. Producing 12 video files exceeded Andrew’s three-video limit, and video generation has stopped. Drive readback verified eight completed PNG originals and seven previously delivered MP4s, comprising four previews and three provider-input clips. The remaining PNGs were empty-site checks or earlier views containing external context. The native lower-route retest generated no clip. See Andrew's render review folder for the review, original flight and receipts.

### Protected tender change

Tender commit `8bc9b0758`, already in merge `0c6e701c4`, added a high-speed rail colour to `frontend/src/data/archetypeShadeMap.ts`. Diff checks against the Codex base found zero changes to that file, `promptAssembler.ts` and `clipRenderToZones()`.

### Open the release PR

1. Open the [CityPrompt compare page](https://github.com/aasedor/CityPrompt/compare/deployment-version...codex/jan2027-release?expand=1). Verify **base** `deployment-version` and **compare** `codex/jan2027-release`.
2. Select **Create pull request**. Use **January 2027 classroom release** as the title. In the body link this progress entry and `TEST-REPORT.md`, include the final check results and both Alembic revisions, and list outstanding acceptance work and decisions.
3. Open it as a draft for review. Record your choices in `APPROVALS.md` and confirm classroom and Lux preview acceptance with the exact release source before marking it ready. The target code freeze is 31 December 2026 and the class begins 8 January 2027. [Lux release process](LUX-RELEASE-PROCESS.md)


## 2026-12-09 — Classroom building catalogue and waterpark review

| Student action | Verified result |
| --- | --- |
| Choose a standard building | All 105 classroom choices resolved a detailed model. The local Model Library served all 85 expected assembly plans and the gallery served the other 20 choices as static models. The 87 library files matched their expected hashes, including two that also have a static route. The scratch repair added 76 published revisions and preserved all 11 existing rows. The post-war bungalow now requests its exact authored dimensions. |
| Find a school | The opt-in local search previously matched 26 civic buildings because the category heading contains “schools”. Searching for “schools” in the editor now returns Courtyard Primary School, Provincial Brick School and Timber Art and Design School. “Elementary school” returns Courtyard Primary School and “art school” returns Timber Art and Design School. The current collection has no high school match. |
| Find an indoor waterpark | In the opt-in local civic collection, Design → Buildings → Schools, civic & recreation → “water parks” shows Winterlight Cove v005, Lantern Lagoon v002 and Station Springs Hotel & Waterpark v003. They have fixed footprints and require a prepared level site. All 49 GLBs and six thumbnails in the private asset package returned HTTP 200 and matched their expected hashes. Their 126,121,564 bytes were verified again after Windows restarted. |
| Find a public pool or splash park | Design → Buildings → Schools, civic & recreation → “swimming pools” includes Living-Roof Aquatic Centre. Design → Parks → Play & sport amenities → “spray parks” includes Urban Splash-Play Plaza. Both are available in the standard collection. |
| Save and reopen a community | A signed-in student workflow placed the three waterparks, aquatic centre, splash plaza and post-war bungalow on a separate Westbrook test site. Following a machine restart the project API returned all six selections and exact revisions. A cold browser showed detailed native geometry for all six, with zero page errors. Its scene counts ranged from 20,600 triangles for the bungalow to 574,045 for the splash plaza at the sampled viewpoints. |
| Zoom between waterpark detail levels | The browser exposed a temporary wireframe when Lantern Lagoon requested its detailed GLB. The camera now keeps the visible waterpark drawn until the next GLB is ready. The regression test holds that download open, checks the same scene object remains visible and then verifies the new pool-deck geometry. |

The private waterpark preview uses the matching `civic-destinations/` package under `frontend/public/` and `VITE_CIVIC_DESTINATIONS=1` in Vite development mode. The exact models, compatible older revisions, footprints and module URLs are recorded in the [local registry](../../frontend/src/data/localWaterparks.json). Andrew's student trials and approval process still govern promotion.

The release worktree holds local evidence in `artifacts/jan2027-test/`. `building-picker-recovery-summary.json` records the 105-model audit. `waterpark-qa-durable-readback.json` records the six persisted selections, `waterpark-restart-local-verification.json` holds the 55 asset checks, and `waterparks-cold-comparison.json` records per-model scene counts, the school and waterpark searches and browser errors. The gallery has all six subject screenshots. In the Lantern Lagoon detail test, the 7,881-triangle model stayed visible during a 5.163-second download, then switched to 131,289 triangles. The local `waterpark-native-screenshot-receipt.json` links the six saved model IDs, revisions and screenshot hashes. The surrounding city tiles had not drawn in the Winterlight and Lantern close-ups. The source fixes are `769342075`, `346b2cd78`, `435fa4f07` and `5e07c7ab2`.

## Calgary shadow study sources

The Present shadow analysis offers four seasonal presets and a five-minute Alberta Time slider across the day. The four-panel PNG uses 10:00, 12:00, 14:00 and 16:00. The Centre City Plan identifies a 10:00–16:00 sunlight-protection window between March 21 and September 21 for the cited open-space assessments. The City's application portal links requirement lists for each application type. The classroom study shows shadows from the proposed geometry. [Centre City Plan, sunlight protection](https://www.calgary.ca/content/dam/www/pda/pd/documents/centre-city/centre-city-plan-one.pdf#page=108) · [Calgary application requirement lists](https://www.calgary.ca/development/permits/carl-application-requirements.html)

At 51°02′40″ N, 114°04′16″ W, NOAA returned solar azimuth and apparent elevation of 104.91° and 12.21° on March 21 at 09:00, 136.33° and 56.53° on June 21 at 12:00, and 213.43° and 9.01° on December 21 at 16:00 in 2027. December uses UTC−6 with daylight saving off. NOAA shows 3.14° elevation at 17:00 and −4.41° at 18:00. The automated test checks the angles against the calculator readings. [NOAA Solar Position Calculator](https://gml.noaa.gov/grad/solcalc/azel.html)

## December 10 release review

| Item | Verification |
| --- | --- |
| Live image and video source | Chrome saved 1136 × 866 Original 3D views on Westbrook and Beltline. Both contain the editor's city context, terrain and proposal. Blue-background samples were 0% on Westbrook and about 0.001% on Beltline. The frontend capture suite covers scene and ground readiness, video sourcing and the blank-frame regression. Backend video request tests round-trip both current and legacy source markers. Fresh video encoding was outside this image verification batch. |
| District report check | Merged Claude's reviewed branch. A fresh Westbrook planning report showed 50.1 m against the M-C1 limit of 14 m and the entered MU-1 limit of 20 m. It showed 2.22 estimated site FAR against 3.0. The current saved-report wording tests pass. |
| Edit after restore | A test restored the project and then saved a bench adjustment using the new details revision. Its simulated server reproduced the 409 before the cache invalidation fix. |
| Public notes | All four documents refer to Andrew's render review folder without exposing the private links. |
| Shadows | Chrome downloaded a single PNG and a 3072 × 1800 four-time sheet on each site. At a fixed camera, the 10:00 and 16:00 June frames differed by more than ten channel levels in 22,300 Westbrook pixels and 300 Beltline pixels. The Beltline trial has one small study building. |
| Before and after | Both sites passed pointer dragging, arrow-key movement and a 3072 × 900 side-by-side PNG download. Both captures used one camera. Existing city detail returned under the proposal. The camera and mask tests cover saved-image alignment and restoring both city masks after capture. |

The hydrated checkout passed 5,062 frontend tests across 569 files and 3,560 backend tests with PostgreSQL. Eight backend tests skipped. Type checking, lint and all 4,659 required runtime assets passed. The production build met the bundle budgets with the three classroom switches off. Chrome made zero paid requests across the review. The free images, screenshots and receipts are in Andrew's render review folder. See [the classroom switch list](MASTER-CHANGES.md#experimental-classroom-switches).

## December 10 design shadow analysis

The Present toolbar opens **Shadows from your design** with the classroom switch enabled. Closing the analysis or leaving Present returns the scene to its original lighting. The analysis remembers its date, time and mode per student and project in the browser. The phone controls start collapsed.

The date and time controls draw on SketchUp's geolocated shadows and Shadowmap's live sun direction. The hours view draws on ArcGIS's sampled ground grid and Forma's point inspection. [SketchUp Shadows](https://help.sketchup.com/en/sketchup/casting-real-world-shadows) · [Shadowmap Studio](https://shadowmap.org/solutions/shadowmap-studio) · [ArcGIS Sun Shadow Frequency](https://pro.arcgis.com/en/pro-app/latest/tool-reference/3d-analyst/sun-shadow-frequency.htm) · [Forma sun hours](https://www.autodesk.com/blogs/design-with-forma/how-to-analyze-your-first-proposal/)

Alberta Time uses fixed UTC−6 from November 1, 2026. The implementation applies recorded Edmonton daylight-saving rules for 1972 through October 2026 and uses fixed UTC−7 on earlier dates. December 21, 2027 at 16:00 is 22:00 UTC. The app computes 213.43° azimuth and 9.02° apparent elevation. NOAA shows sunrise at 09:37 and sunset at 17:32 with the same location and offset. [Alberta Time](https://www.alberta.ca/albertas-new-time-system-abt) · [NOAA sunrise and sunset](https://gml.noaa.gov/grad/solcalc/sunrise.html)

The time view renders shadows from buildings, parks and trees onto authored surfaces and a transparent receiver at the design datum. The hours view casts rays against the authored triangles in a bounding volume hierarchy in a Web Worker. The worker steps by 15 minutes from the chosen start, weights a partial final interval and tracks night separately. The grid uses one-metre cells for typical sites and increases spacing above 120,000 cells. The default 10:00–16:00 window draws on Calgary's sunlight-protection section. [Centre City Plan](https://www.calgary.ca/content/dam/www/pda/pd/documents/centre-city/centre-city-plan-one.pdf#page=108)

| Saved site | 1366 × 768 calculation | 390 × 844 calculation | Desktop centre-cell result |
| --- | --- | --- | --- |
| Westbrook | 1.34 s | 1.26 s | 3.75 h sun and 2.25 h shadow |
| Beltline | 0.03 s | 0.02 s | 0 h sun and 6 h shadow |

Both viewport sizes and both sites used 1 m cells and 24 samples. Browser screenshots cover June 21 at 10:00 and 16:00, December 21 at noon, daylight playback, an inspected hours cell and the return to Design. Both projects downloaded a stamped single PNG, hours PNG and four-time sheet. The browser checks found zero Google tile shadow casters or receivers, zero page errors and zero paid render requests. Switching the analysis off restored the editor light objects and settings. The captures and screenshots are in the render review folder.

The Westbrook centre-cell hand check counted nine of 24 samples in direct shadow, at 11:45 through 13:45 inclusive. Two-sided Three.js raycasts against the displayed proposal independently returned the same 135 shaded minutes. The frame sheet also shows the partially filtered edges in the visual shadow map.

Chrome verified the five-minute arrow-key step, playback through sunset, map-point inspection, threshold editing, and restoration of the date, time and mode after a reload. The Present controls switch directly between shadows, Image, Video and Before/After. A December 21 Westbrook original at 16:00 Alberta Time records the authored shadows extending beyond the site boundary over the surrounding map.

Type checking and lint passed. The 84 related tests passed under both UTC and America/Edmonton. The production build met all four performance budgets with the three classroom switches off. Total JavaScript was 8,748,979 bytes against the 8,749,056-byte cap. The runtime manifest records the new analysis source files and retains the 4,659 required assets.
