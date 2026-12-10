# January 2027 classroom release test report

## Rosscarrock overnight checkpoint

The nine-to-seven building revision, five actual Sunburst images, five-format download and remaining acceptance issues are recorded in [current verification](PROGRESS.md#current-verification). The [delivered originals and source views](https://drive.google.com/drive/folders/1NB6TApTn54EWBdL7v8HKZZXclN8whXEO) include the student workflow and individual receipts.

## December 9 student corrections

The signed-in local classroom editor uses the live project API, the Model Library and the Calgary globe. Tests used saved classroom test projects. The [item-by-item table](PROGRESS.md#item-by-item-status) tracks the 51 release items.

| Student action | What the local browser showed |
| --- | --- |
| Click a community on the map | Five complete community areas loaded around 800 Macleod. Physical map clicks opened the 2021 Census profiles for Downtown East Village (3,140 residents in private households) and Downtown Commercial Core (8,225). The list opens the same records. |
| Import a projected GIS layer | A zipped Shapefile with NAD83 UTM zone 11N coordinates imported from Site Context at HTTP 201 on a Beltline copy. After a full reload the layer returned at HTTP 200. Authenticated readback confirmed all four WGS84 corners within 1e-7 degrees of the independent source polygon. |
| Reshape a proposed zoning boundary on a phone | A trusted touch drag on Beltline moved the first R-CG corner from screen position (79, 421) to (92, 428) on the globe. A second touch moved the outline in the 2D corner editor. Undo restored all three original outlines in both cases. The session issued zero study saves. See `dec09-s8-touch.json`. |
| Inspect existing land use | The CR20-C20/R20 card opened with dropdowns for uses, setbacks, parcel and building limits, parking and access, and approval. The limits panel linked the district's 3.0 base floor area ratio, 20.0 incentive ceiling and height provisions to the bylaw. |
| Tilt a policy overlay over downtown Calgary | In the 30° oblique view, the sampled MDP sheet tile had 4,225 vertices, tested against scene depth, and appeared behind the towers. Overhead it returned to the printed sheet with 25 vertices. A physical map click in the optional vector layer opened the Skeletal Light Rail Transit card. See `student-edits-review/07c-mdp-clicked-route.jpg`, `07d-mdp-printed-map-in-3d.jpg` and `07e-mdp-printed-map-overhead.jpg`. |
| Find and reopen buildings | All 105 standard building choices resolved. The three private indoor waterparks, Living-Roof Aquatic Centre, Urban Splash-Play Plaza and post-war bungalow reopened on a separate student project with their actual model geometry. See the [catalogue evidence](PROGRESS.md#2026-12-09--classroom-building-catalogue-and-waterpark-review). |
| Approach and cross a bridge | Both footways, the road and cycles connect to the banks on the steel truss and stone arch. On the truss, a continuous 121.924 m first-person walk recorded 232 surface samples through both ramps, the span and the upper landing. The deck sidewalk reached 5.15 m. |
| Leave first-person Walk | A pointer click at 940 × 620 and a touch tap at 390 × 844 reached the 74 × 44 CSS-pixel Exit Walk button. Each returned to the previous design panel state. |
| Look past a downtown building | In a Beltline copy a high control showed both parts of an imported building. From 5 Street SW and 13 Avenue SW, real city buildings occluded both meshes and the graphics test counted zero visible samples. The former proposal-only capture missed this occlusion. The release image source is now the live editor scene. The original tester viewpoints remain unavailable. See `d12-beltline-depth-browser.json`. |
| Rotate and move a house precisely | The Anderson cottage rotated to −179° around its centre and moved 8.1 m west and 47.7 m south using the numeric controls. A subsequent map drag shortened the distance to a fourplex from 17.041 m to 15.648 m and kept the cottage’s heading. The saved result survived a new session. |
| Clean up a map fragment and undo it | The editor confirmed a 4 × 4 × 3 m cut, saved one Before map cleanup version, then hid the fragment. Undo restored the original empty cleanup list. All 16 drawings remained after reopening. See `student-edits-review/classroom-move-cleanup.json`. |
| Change and copy asphalt | On an Anderson copy, a student changed asphalt to gravel and back, then pasted an offset copy at HTTP 201. The three asphalt drawings reopened at HTTP 200. Returning to Projects unmounted the globe with zero page errors. See `dec09-d5-proof.json`. |
| Save a change with a late response | Chrome held a genuine successful PUT response for 19.036 s. One read at 15.475 s confirmed the saved 1.30 m deck setting. The editor returned to Drawings saved, then saved a change back to 1.34 m without a reload. |
| Select an export type | Each of DXF, GeoJSON, SVG, PDF and GLB downloaded directly from Anderson. The two-format and five-format ZIPs contained the selected files and instructions. The standalone GLB was 13,204,204 bytes. |
| Import and place a building | Both a GLB and an embedded glTF uploaded and placed at HTTP 201 on an Anderson copy. A fresh browser reopened both at HTTP 200. Each two-part model retained its 6 × 9 × 9 m dimensions and vertical material order. These checks complete the six-format placement and reopen matrix. See `d4-anderson-import-browser.json` and `d4-anderson-import-cold-reopened.jpg`. |
| Compare render styles | Both student render panels group the styles by type and put Render model first. Fresh projects show GPT Image 2.6 Sunburst while account availability loads. In native Chrome the Photo and Watercolour samples both loaded at 960 × 560 before the west-facing Street View render. The gallery returned a 1216 × 736 AI illustration for review and a geometry-preserving fallback. The exact source matched the saved request byte for byte. One successful job used 106 CityPrompt image credits. [Westbrook Street View originals and screenshots](https://drive.google.com/drive/folders/1OhVQD6Sx2MhWW39MCIGw2KHb0lDYY0DE). |
| Reopen a low drone route | Withheld cold model downloads for 13.77 s. The detached capture scene then mounted all three detailed buildings. All five positions on the lower 41.81 m route passed. This retest did not encode another video. |

The visual material audit found 19 distinct local test PNGs and 12 MP4 files. The previous runs exceeded Andrew's three-video limit. Drive readback verified eight completed PNG originals, four video previews and three provider-input clips. One paid Omni submission returned HTTP 403 without a provider job, output or usage receipt. [Review folder](https://drive.google.com/drive/folders/1ShDXmefQd-1bUGqPN3pK9dGAHrxcLvXZ)

### Site feature selection and transit

On the downtown test copy, nine signed Chrome checks passed without a page error. Students could select a community from the map or list, a transit stop, Macleod Trail SE, a grouped permit, a Primary Transit Network route, a land-use district, a North Hill local-plan area and an imported courtyard polygon. The grouped marker opened BP2026-19576 and its second permit. The land-use list selected CR20-C20/R20 and the map selected CC-ET. The courtyard kept both rings and a click in its empty centre cleared selection. Switching the policy layer to its other format also cleared the previous highlight. Thirty focused tests across nine files passed. See `site-selection-proof/browser.json`.

The two downtown Census communities shared 485 boundary segments. Comparing the overhead screenshot with the same camera and the layer off found visible fill changes at 556 of 557 sampled positions in Downtown Commercial Core and 854 of 856 in Downtown East Village. The 30° view used globe depth. Downtown East Village opened from the map and the accessible list switched from Commercial Core to Bridgeland/Riverside. See `site-selection-proof/pixel-observations.json`, `site-community-boundary-overhead.png` and `site-community-oblique.png`.

With the all-routes citywide checkbox off, the app drew all 10 published 304 MAX Yellow paths (1,269 source coordinates and 4,237 ground-following segments), including the turnaround about 12.6 km south of downtown. All five Red Line paths drew 7,475 segments. The plotted ends of every path on both routes were within 1 mm of their corresponding source positions. Choosing All routes again restored 32 nearby routes at 800 Macleod. Along approximately one kilometre of 6 Avenue SW, an 89° image showed route ink at all 165 sampled road positions. The older build missed four consecutive positions with the same camera and tiles. At 38°, downtown buildings hid the line behind them. Both runs had zero page errors. The visibility sample covers this street stretch. See `s4-transit-before.json`, `s4-transit-after.json` and `student-edits-review/s4-transit-after-woodpark-terminal.jpg`.

### Archie Town planning quantities

The signed-in editor generated a new report at HTTP 201 on a four-building copy made from the saved Archie Town inputs. The trial checked the same 19 rows in the editor and the printed five-page PDF. The printable HTML returned HTTP 200, the native print action opened and the browser reported zero page errors. The original report retained the same analysis, plan version, timestamp, revision and decisions.

| Quantity | Editor and printed result |
| --- | --- |
| Buildings and site area | 4 buildings on 26,881.52 m² |
| Estimated gross floor area | 35,704.32 m², or 384,318.1 ft² |
| Estimated floor area ratio | 1.33 |
| Estimated homes | 159–231 self-contained dwellings |
| Estimated homes per hectare | 59.15–85.93 units/ha |
| Retail units | Not recorded |

The housing range includes 66 recorded or programme dwellings and the available catalogue estimates. The report keeps recorded quantities and the calculations in its details. Indicative value still awaits Andrew’s decision #15. The new report, archived readback and PDF checks are in `archie-report-proof/native-report-check.json`, `archive-after.json`, `pdf-readback.json` and `printable-report.pdf`.

### Detailed catalogue building in Present

A normal student session previously received HTTP 409 on a saved four-building plan because one building had a published GLB and lacked a separate LEGO recipe. The placement request now returned HTTP 200 for all four buildings. Chrome retrieved Bath Stone Grand’s 8,594,664-byte GLB at SHA-256 `705fc02b21d5704bf6b97a565b1c48df079b47d8d4f38f5304f5fb0d623b0284`. Both Image and free Video opened across a full reload. The session made zero media-generation calls and reported no page errors. See `student-edits-review/fixed-glb-present.json`.

### Windows downloads

In installed Google Chrome on Windows, the single-format export saved `Archie-Town---classroom-quantity-report-trial.dxf` (2,637 bytes) to the default Downloads folder. The trial deliberately canceled the first automatic ZIP download. Clicking the visible **Save … again** link saved `Archie-Town---classroom-quantity-report-trial-export.zip` (8,596 bytes) to the same folder. Chrome recorded both completed downloads and zero page errors.

ezdxf 1.3.4 opened the R12 DXF and found one closed site boundary and four closed building outlines. The ZIP passed every CRC check and held the same DXF byte-for-byte, a GeoJSON with five polygons and a README. AutoCAD, Rhino, Illustrator and QGIS desktop import checks remain open. Receipts and screenshot are in `windows-downloads-proof/native-2026-12-10T03-39-48-143Z.json`, `readback-2026-12-10T03-39-48-143Z.json` and `export-download-link.png`.

### Four Anderson street pairings

The signed production-build editor saved eight student-drawn roads as four versions on an Anderson copy. The source project's 16 drawings retained their geometry and properties. The geometry diagram is derived from the saved streets. The separate collector settings image is a browser screenshot.

| Pairing | Result |
| --- | --- |
| Curved local and collector | 16 m and 23 m streets formed a three-arm T at 45.1°. The curved collector expanded three control points into 15 route stations. |
| Two local streets | Two 16 m streets formed a four-arm crossing at 45.1°. |
| Arterial and collector | A 30 m arterial met a 23 m collector in a three-arm T at 90°. |
| Protected-cycle arterials | Two 36 m streets met at 90° with four arms, two walking bands and two cycle bands on each street. |

The 23 m collector settings opened. The curved T generated two logical curb returns, but the attempted sidewalk clicks did not open their editor. Saving a corner, reopening legacy T settings and assessing seams, conflicting depths, marking alignment and furniture clearance remain open. Evidence is in `student-edits-review/anderson-junction-matrix.json`, `anderson-junction-geometry.png` and `anderson-collector-settings.png`.

### District catalogue use matches

The D2 matcher tests verified Crystal Brewhouse against the discretionary *Brewery, Winery and Distillery* use in CC-X §1164(3), CC-COR §1181(3) and C-C1 §740(3), definition 156.1. The mass-timber campus matched *Post-secondary Learning Institution* in CR20-C20/R20 §1307(3), definition 263. All 34 focused zoning tests passed. These are catalogue-use matches. Site-specific development permit decisions remain with the City.

### Policy map loading on Anderson

These signed-in Chrome trials used the same Anderson site, 4.096 Mbps download, 60 ms latency and disabled browser HTTP cache. Warm toggles reused decoded textures. Each time is measured from the map switch to a complete sheet in the active 3D scene.

| State when the student opened MDP Urban Structure | First complete visible sheet | Full detail | Second toggle |
| --- | ---: | ---: | ---: |
| City still loading, before the complete-detail fix | 22.987 s | 22.987 s | 0.040 s |
| City still loading, after the fix | 14.311 s | 14.311 s | 0.032 s |
| City loaded, after the fix | 0.899 s | 0.899 s | 0.040 s |

City-network activity varied between the two loading runs. A separate controlled trial held the actual overview response after all four site tiles arrived. The earlier version still showed zero tiles. The corrected version displayed all four textures together before the overview was released. Each warm run made zero additional overview requests. The city-loaded case met the 1.5 s first-display, 4 s detail and 300 ms warm targets. A slow cold start during concurrent city downloads and the Lux-host timings remain open. Local receipts are `dec09-s9-hold-before.json`, `dec09-s9-hold-after.json`, `dec09-s9-settled.json`, `dec09-s9-fixed-loading.json` and `dec09-s9-fixed-cityReady.json`.

### Claude model handoff

The [reviewed GLB commit](https://github.com/aasedor/CityPrompt/commit/66ff985e64dd973b775f8b6afa9863e9ae2dac13) contains 19,610,304 bytes in Git LFS. Each full SHA-256 matched the independent review after rebuilding and again after fetching into an empty LFS cache. The table shows the first 14 hexadecimal characters for identification.

| Pilot | Revision | SHA-256 prefix | Student-trial preflight |
| --- | --- | --- | --- |
| Laneway House | v007 | `945f61fec07daf` | Pass |
| Vancouver Special | v006 | `4a573f8c3fcd15` | Pass |
| Mile End Triplex | v006 | `c945ce005e05aa` | Pass |
| Brick Main Street | v006 | `a83c1f931e1f70` | Independently inspected reference-file hashes required |
| Junction Loft | v004 | `a776d77e181c3e` | Pass |
| Concert Hall | v009 | `3324f4e6c6eb74` | Inspected reference hashes and explicit outstanding critical or major findings required |
| Light Rail Stop | v002 | `5437edced13134` | Independently inspected reference-file hashes required |
| Ski Slope Plant | v010 | `a1398ea088f112` | Inspected reference hashes and explicit outstanding critical or major findings required |

The preflight checks the package for a student trial. Andrew records each eventual approval after that trial. Silo Cluster was excluded as requested.

## Direct project creation link

T1 originally returned HTTP 422 because the editor treated `new` as a project ID. On 9 December the signed-in classroom session opened the form at `/projects/new/`. Cancel returned to Projects. The New Project button reopened the form and browser Back closed it. A separate Chrome regression checked those steps and observed zero requests for a project with the ID `new`. Eight project-list tests passed. Evidence is in `artifacts/jan2027-test/t1-live-new-project.jpg` and `t1-browser-green.log`.

## Starter assets and local services

The local January API on 9 December reported ready for the database, Redis, object storage, image worker and reference worker. The independently running worker and scheduler were connected to the classroom test database. The starter-assets gate returned unavailable, so the combined readiness endpoint returned HTTP 503.

The old roster sync targeted both live catalogues. The updated command synchronizes a separate packaged copy of the frozen release roster. The frontend keeps its 53 runtime records and the backend keeps its 46. Release preflight now checks the exact choices available to students, API street revisions, review evidence and the bytes of each dependency. The September acceptance package matched 31 of 48 dependencies. The current picker has one identical frozen choice, six changed placements or revisions and two absent choices. The September runtime review cannot certify the resulting January selection. The evidence is in `artifacts/jan2027-test/acceptance-starter-after.json` and `acceptance-starter-lock-analysis.json`. Twenty release-script tests and 27 backend startup and street-contract tests passed.

Westbrook Commons contains 12 saved drawings. Five building placements resolve to four distinct GLB 2.0 files. The two Switchback buildings share their studio model. A signed-in browser displayed the plan against live Calgary tiles. Each exact model returned HTTP 200 through the local app and its geometry parsed successfully. Local evidence is in `westbrook-live-models.json` and `westbrook-live-student-editor.jpg`. The screenshot documents the editor display.

## Phase 1 baseline

### S7 built-form data

On 9 December 2026, compared 20 built-form rows with the City's online Land Use Bylaw 1P2007. The numeric defaults matched. Corrected the summaries of the R-CG depth exception and the R-G parcel-area and rear-setback exceptions. The dataset still has 17 districts and 84 rules. The other rows and recorded base values were identical in a before-and-after comparison. [City of Calgary Land Use Bylaw](https://www.calgary.ca/planning/land-use.html)

| District | Bylaw sections checked | Observed values and conditions |
|---|---|---|
| R-CG | 529, 534, 535, 537, 539, 540, 542(7) | 75 units/ha. Coverage of 45%, 50% or 55% for the listed uses according to density. General depth of 65%. Front, side and rear minima of 3.0 m, 1.2 m and 7.5 m before applicable exceptions. Soft landscaping covers 30% of the landscaped area. [Part 5, Division 11](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=5&div=11) |
| R-G | 547.7, 547.8, 547.10–547.12 | General area of 150 m² per unit, with carriage house lot and Cottage Housing Cluster exceptions. Coverage of 60% generally and 70% on a laned parcel, subject to the parking reduction. Front, side and rear minima of 1.0 m, 1.2 m and 7.5 m before applicable exceptions. [Part 5, Division 12](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=5&div=12) |
| R-C1 | 393, 396–398 | Maximum coverage of 45%, reduced by 21 m² per required stall outside a garage. General contextual-front rule subtracts 1.5 m, with a 3.0 m floor. General side and rear minima are 1.2 m and 7.5 m. [Part 5, Division 3](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=5&div=3) |
| R-C2 | 432, 435–437 | Maximum coverage of 45%, reduced by 21 m² per required stall outside a garage. General contextual-front rule subtracts 1.5 m, with a 3.0 m floor. General side and rear minima are 1.2 m and 7.5 m. [Part 5, Division 5](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=5&div=5) |

The online consolidation still gives 75 units/ha in section 529. Amendment 25P2026 limits section 535(2) to applications submitted before 5 August 2026. R-CG height and the contextual R-C1/R-C2 height entries also agreed with sections 541, 399 and 438. The district card browser check and review of the remaining built-form rows are pending. [2026 amending bylaws](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?div=2026&part=Amend)


### Browser evidence to date

Screenshots and logs are local under `artifacts/jan2027-test/`. The test database contains synthetic accounts. Signup rejected the test plan's `.local` address with HTTP 422, so the browser checks used the reserved example.com domain.

| Check | Result | Evidence or remaining check |
|---|---|---|
| S1, S4 | Partial pass | `phase1-site-sections.png` shows Site Context, Land Use and Policy in order and Transit under Site Context. Drawer placement, route filtering and stop card remain. |
| S8 | Partial pass | `phase1-land-use-studio-name.png` shows the new studio name. Drawing improvements remain. |
| S12 | Partial pass | GIS import entry was visible. Importing each real format remains. |
| D4 | Partial pass | Production preview returned HTTP 200 and `application/wasm` for the Rhino loader. Real-file import trials remain. |
| D3b | Partial pass | 86 focused tests passed. See the [later four-pairing browser trial](#four-anderson-street-pairings). |
| R1 invitation | Pass | A signed-in editor accepted the local invitation and opened the same project in a separate profile. |
| R1 versions | Partial pass | `phase1-version-backups.png` shows named save, restore and the automatic backup. Restore after a multi-object edit and save-as-copy remain. |
| R1 activity | Fail | The editor saved a five-corner boundary via HTTP 201. The banner missed the 31.5-second window and eventually appeared. `phase1-r1-delayed-teammate-change.png`. |
| R2 | Pass for the save regression | `phase1-production-report-probe.png` captures the original HTTP 422. `phase1-report-after.png` and `phase1-report-with-boundary.png` show the successful local retests. New production build, authored buildings and PDF checks remain. |
| X2 | Partial pass | Software rendering produced the GPU advice during initial inspection. Dedicated hardware and Help remain. |

Remaining Phase 1 browser coverage includes S2, S3, S5, S6, S7, S11, D2, D3, D5, D8, D9, D10, D11, P4 and X1, plus the Lux and tender production journeys. The final Anderson and Beltline walkthroughs are Phase 3.


### Additional local results

| Check | Result | Evidence or remaining check |
|---|---|---|
| S1 drawer | Pass | The Map layers drawer showed Site Context, Land Use and Policy in the same order. `phase1-layers-drawer.png`. |
| S9 Map 1 Urban Structure | Baseline, slow | One cache-disabled Chromium run at 4.096 Mbps down, 3.072 Mbps up and 60 ms simulated latency delivered the 442,288-byte overview 46.27 s after opening Policy and 45.17 s after ticking the map. This measures HTTP completion. The after measurement and texture-ready timings remain. `phase1-s9-mdp-overview.png`. |
| S9 Map 1 Urban Structure | Faster, targets open | Cache-disabled Chromium on the same downtown fixture and throttling delivered the 442,288-byte overview in 21.88 s after the toggle attempt. The scene showed one texture across four visible surfaces and still used that overview at 34.05 s. The warm toggle mounted cached detail in 1.07 s and made zero new overview requests. The 1.5 s cold, 4 s detail and 300 ms warm targets remain open. `phase2-s9-raster.png`. |
| S9 CTP Map 1 | Worker and local scope verified | In Chromium on unthrottled loopback, the 5A scene showed the seven in-window categories after 1.83 s. Show citywide launched a second worker and loaded all eight. No page errors. `phase2-s9-browser.json`, `phase2-s9-vector.png`. |
| S9 public host headers | Deployment follow-up | The public `www.cityprompt.ca` WebP returned HTTP 200, 442,288 bytes and `Cache-Control: public, max-age=3600`. With gzip accepted, 5A returned HTTP 200, `binary/octet-stream`, 6,785,090 bytes and no Content-Encoding. No Lux preview URL established. |
| D7 Design | Pass | The Design step had no Render this view button. `phase1-design-workflow.png`. |
| R1 guest link | Partial pass | A signed-out browser could view the presentation and saw the read-only notice. The Share heading still reads Presentation link. `phase1-read-only-presentation.png`. |
| D4 accepted formats | Partial pass | The real Design import control accepts .glb, .gltf, .obj, .fbx, .dae and .3dm. `phase1-building-import-entry.png`. |

### S7 Council follow-up

Calgary Council enacted the six local area plan amendments on 16 November 2026, at the end of the hearing that opened on 9 November. The plans show the adopted Limited Scale rules alongside their map snapshot edition. Chromium confirmed 38P2026 (North Hill), 39P2026 (East Calgary), 40P2026 (Riley), 41P2026 (South Shaganappi), 42P2026 (Chinook) and 43P2026 (West Elbow). The notice did not appear on Heritage, Westbrook or Beltline Part 1. No page errors. Evidence is in `phase2-s7-browser.json` and `phase2-s7-riley-amendment.png`. [City Limited Scale policy](https://www.calgary.ca/planning/local-area/lap-limited-scale-policy.html), [Council minutes, item 7.3.1](https://pub-calgary.escribemeetings.com/Meeting.aspx?Id=b2a6ece3-36ee-41e2-b964-003e8ed8c692&Agenda=PostMinutes&lang=English&Item=43)

Council defeated 24P2026 (60 units/ha) on 23 July 2026. The current R-CG maximum in section 529 remains 75 units/ha. Council passed the separate rear-yard amendment 25P2026. [Council minutes, item 7.3.1](https://pub-calgary.escribemeetings.com/Meeting.aspx?Id=a4998327-6e8d-4cb0-8e12-90260f7ca4d1&Agenda=PostMinutes&lang=English&Item=43), [Current Land Use Bylaw, Part 5, Division 11](https://www.calgary.ca/planning/land-use/online-land-use-bylaw.html?part=5&div=11)

## Phase 3 production preview

The following tables describe the initial Phase 3 run. The [December student corrections](#december-9-student-corrections) and [current item status](PROGRESS.md#item-by-item-status) record the subsequent checks. The Chromium trial used the production build of `99595f48a` at `http://localhost:5178` and the isolated January database and storage. The UI created the Anderson LRT and Beltline projects on the named sites. The previous downtown fixture is named Jan2027 scratch — Downtown collaboration. Screenshots, response receipts and downloads are under the ignored `artifacts/jan2027-test/` directory.

| Project | Saved location | Evidence |
| --- | --- | --- |
| Jan2027 Test — Anderson | Anderson Station Way SW, Calgary. The site follows the park-and-ride west of Macleod Trail. | `phase3-anderson-setup-project-open.jpg`, `phase3-anderson-boundary.json`. HTTP 201 for creation and the eight-corner boundary. Reload reopened the boundary. Removing one corner saved seven. `phase3-anderson-seven-corners.jpg`. |
| Jan2027 Test — Beltline | 445 11 Avenue SW, Calgary. The study block lies between 4 and 5 Street SW by 11 Avenue. | `phase3-beltline-setup-project-open.jpg`, `phase3-beltline-boundary.json`. HTTP 201 for creation and the four-corner boundary. Reload reopened the boundary. |

### Site checks

| Item | Result | Evidence |
| --- | --- | --- |
| S1, S2, S3, S4 | Pass for menu, toggles and route filter | `phase3-beltline-site-order.jpg` shows Site Context, Land Use and Policy. Street names, Street types, transit routes and stops switched on. The Red Line was selected. `phase3-beltline-live-layers.jpg`. The earlier Site run opened the arterial classification card and the drawer. Later checks exercised the stop card and complete route shapes. See [Site feature selection and transit](#site-feature-selection-and-transit). |
| S5, S5b | Pass on the earlier local Beltline fixture | The City profile matched the population of 25,880 and density of 8,806/km². The clipped community polygons retained filled land and holes. The final projects retain their Site controls. |
| S6, S6b, S6c | Pass in earlier local checks | Verified current City permit statuses, level property outlines and removal of the dataset returning 403. `phase2-permits-after.json`, `phase2-assessments-after.json`, `phase2-growth-after.json`. |
| S7 | Beltline district selection passes, coverage remains | A native map click opened Direct Control DC50Z2001. CC-COR opened from the legend with source-linked height, permitted and discretionary uses. Its built-form section explicitly says it has not been checked. `phase3-beltline-district-map-click.jpg`, `phase3-beltline-district-card.jpg`, `phase3-beltline-district-proof.json`. Earlier work checked 20 rules and verified all six enacted Local Area Plan amendments. |
| S8 | Mixed study passes in Beltline | The final 2D corner editor assigned City areas DC50Z2001 and DC255D2017SITE2 to R-CG, added a four-corner custom civic area and saved all three features at HTTP 200. The same layer returned after reload. `phase3-beltline-study-saved.jpg`, `phase3-beltline-study-proof.json`. The earlier fixture verified globe parcel selection and mobile place/undo/cancel. Native phone dragging remains. |
| S9 | Faster, targets open | With equal throttling, the MDP overview response improved from 45.17 s to 21.88 s. Warm mounting took 1.07 s. The 1.5 s overview, 4 s detail and 300 ms warm targets and Lux response headers remain open. |
| S11 | Pass for creation, corner removal and reload | Anderson saved eight corners and then seven. Beltline saved four. The opacity decision was closed before this work. |
| S12 | Pass for native GeoJSON | The Beltline Site Context entry imported a one-polygon WGS84 GeoJSON file at HTTP 201. The saved reference returned at HTTP 200 after reload. No browser errors or failed requests. `phase3-beltline-gis-imported.jpg`, `phase3-beltline-gis-proof.json`. A zipped Shapefile browser import remains open. |

### Design checks

| Item | Result | Evidence |
| --- | --- | --- |
| D1, D2 | Part verified | The real building picker showed the classroom categories. The underlying production picker includes Industrial, Utilities & Transit. Three building types were placed through the UI in the initial Anderson build. Exact model and trial availability for the clay candidates is listed in APPROVALS.md. |
| D3, D3a | Pass for the authored road and edited section | Saved an arterial and a custom 20 m collector. Changed a travel lane to 3.05 m, compensated in the planted boulevard, selected Oak and a timber bench, and saved the section to the project. `phase3-anderson-collector-section-saved.jpg`, `phase3-anderson-custom-collector.jpg`. The earlier Chromium test also opened the section PDF. |
| D3b | Pass for the two authored intersections | Both the perpendicular crossing and the approximately 60° local junction saved in Anderson. `phase3-anderson-four-way.jpg`, `phase3-anderson-sixty-degree-t.jpg`. A later [four-pairing trial](#four-anderson-street-pairings) covered the curved collector and branch angles. |
| D3c | Part verified | The tied arch saved with two structural controls and its extended footprint. Both walked connections saved to the offset landings. The steel truss road span also saved. `phase3-anderson-tied-arch.jpg`, `phase3-anderson-bridge-west-landing.jpg`, `phase3-anderson-bridge-east-landing.jpg`, `phase3-anderson-steel-truss-road-bridge.jpg`. The full Walk test, S-flyover test and unequal-bank cases remain open. |
| D3d, D3e | Asset checks pass, choices await Andrew | The final production origin served all 110 card images and 107 nominated reference images with HTTP 200 and bytes matching the hydrated checkout. `phase3-picker-http.json`. Three exact registered images still need a routing decision. |
| D4 | Part verified | The earlier production browser imported the six accepted formats and served the Rhino loader with `application/wasm`. Laboratory GLB and embedded glTF placement and the final project import sequence remain open. PLY/LAS awaits #14. |
| D5 | Saved surface and asphalt copy pass, console error open | Anderson saved an unassigned surface at HTTP 201, changed the finish to asphalt at 200, pasted a distinct asphalt surface at 201, and reopened both. The editor showed the striped unassigned state. Chromium reported `a.dispose is not a function` during the round trip. `phase3-anderson-surface-unassigned-hatch.jpg`, `phase3-anderson-surface-asphalt-copy.jpg`, `phase3-anderson-surface-proof.json`. |
| D6 | Source diagnosis verified | Placed figures share a landscape capture identity. The proposed figure inventory and January fallback await approval #12. |
| D7 | Pass | Design showed authoring and export actions. The Image entry was in Present. `phase3-anderson-design-overhead.jpg`. |
| D8 | Pass in independent readers | The real Anderson ZIP exported 24 shapes. The DXF loaded 24 entities across four layers with zero audit errors. The GeoJSON had 24 valid geometries. The SVG and vector PDF used the same 420 × 594 mm plan at 1:500, with 11 PDF layers. The GLB opened with 187 meshes and a 122.59 × 14.10 × 141.43 m extent. `phase3-d8-student-export.zip`, `phase3-d8-format-proof.json`. AutoCAD, Rhino, Illustrator and QGIS desktop checks remain open. |
| D9 | Part verified | Automated placement checks passed. Exact move, rotation retention and the numeric-field check on Anderson remain open. |
| D10 | Pass | The five-click tight walking curve saved, producing 11 centreline vertices. `phase3-anderson-tight-walk.jpg`. |
| D11 | Part verified | Confirmation, undo and pre-cleanup backup have focused test coverage. The full cleanup and undo on the final project remain open. |
| D12 | Part verified | Two controlled WebGL views and the offscreen capture preserved foreground occlusion. The final Beltline tower viewpoints remain open. |

### Present and collaboration checks

| Item | Result | Evidence |
| --- | --- | --- |
| P1, P5 | Four free captures pass | In Anderson, the 1366 × 768 aerial and street views both yielded 966 × 704, the 1440 × 900 oblique yielded 1040 × 836 and the 390 × 844 phone oblique yielded 390 × 405. All matched the live buffer with 0% canvas overlap. Five structural landmarks in each view matched at zero pixel offset using grayscale patch correlation (0.961–0.999). `phase3-p1-landmark-check.json`. The first Image action was free. The remaining viewport/view combinations and paid providers are unverified. Drive checksums match the four local originals. |
| P2 | Needs Andrew | The free capture checks and proposed paired trials are recorded in the reference experiment. Approval #13 covers six Gemini calls. |
| P3 | Pass on previous integrated preview | Compact Image controls and one fixture result fit at 1440 × 900 and 1366 × 768. Street View opened through Walk with More options collapsed. `phase2-p3-layout.json`. |
| P4 | Pass on previous integrated preview | One Plan map label was renamed and hidden. Both choices survived reload, the legend categories could be toggled and Back to 3D worked. `phase2-p4-browser.json`. |
| V1 | Earlier MP4 playback check | An earlier live-context preview played in Chrome. A subsequent Anderson playback trial on the previous capture path follows a 52.7 m route through three camera points. It is H.264, 1280 × 720, 24 fps for four seconds. All 96 distinct frames decoded. Native Chrome played and sought to 2.7 s. See the [delivered original and review note](https://drive.google.com/drive/folders/1_0JhoJAyGfbHPcsdJkEJbRv6pl4qx82n). |
| R1 | Part verified | In the earlier two-account run, the owner saw the banner in 29.268 s. Named restore and backup recovery succeeded. In final Beltline the signed-in editor accepted the invite and had editing controls. The guest presentation was read-only, a named version saved at HTTP 201, and Save as copy opened a distinct project at HTTP 201. `phase3-beltline-sharing.json`, `phase3-beltline-copy.json`. The final editor's corner selection timed out. Viewer invitation/revoke and multi-model restore on the final project remain. |
| R2 | Pass for real report and printable PDF | Anderson returned 201 and reported a site area of 21,425.61 m². It showed 1,411.2 m² of known gross floor area, 13.54 units/ha and an unknown FAR while building measurements were incomplete. The report displayed the two unchecked bylaw findings with source links. The saved report returned HTML at HTTP 200, and the printed HTML produced six A4 pages. `phase3-anderson-planning-report.jpg`, `phase3-anderson-planning-report.pdf`. Value waits for approval #15. |
| X1, X2 | Part verified | The browser displayed the software-rendering advice and Help retains its graphics steps. The performance panel measured 2 fps on this software-rendered view. A physical integrated-GPU comparison and a timed error-toast retest remain open. |
| H1 | Pass in project-page tests and native preview | All nine steps completed in signed-in Beltline at 1366 × 768 and 390 × 844 with zero browser errors or failed requests. `phase3-beltline-help-1366x768-H1.jpg`, `phase3-beltline-help-390x844-H1.jpg`. Two project-page tests also verified focus returning to Help. |

### Transit service snapshot and saved preferences

The 9 December 2026 run of `python tools/policy_maps/fetch_transit_service.py --output artifacts/transit-service-2026-12-09` retrieved 261 routes, 7,856 source stop rows and 11,452 route associations. The published layers contain 261 routes and 6,234 active stops. The geometry sources were updated 3 December and the associations 9 December. Every route UUID had changed since the October snapshot. Comparing both snapshots verified that all 251 continuing route numbers retain their saved picker IDs and that the new City UUIDs are unique. Each active stop has at least one route association. Winter changes were announced on 30 November for 21 December. [Calgary Transit news](https://www.calgarytransit.com/news.html), [winter changes](https://www.calgarytransit.com/news/winter-service-changes-2026.html), [routes](https://data.calgary.ca/d/hpnd-riq4), [stops](https://data.calgary.ca/d/muzh-c9qc), [stop-route cross-reference](https://data.calgary.ca/d/pm3p-838w).

Clipping the refreshed snapshots to the saved Beltline boundary plus 1 km yielded 33 routes (676 line vertices) and 180 stops. Its previous 2 km window yielded 42 routes (1,895 vertices) and 373 stops. Station 6827 at 8 Street SW lists routes 201 and 202. These counts come from the application geometry functions. Three generator tests passed. The five transit tests covered route persistence, stop details, the one-kilometre view, citywide restoration and the versioned request. The later student run opened Westbrook stop 7458 and verified the full individual route and nearby overview. The refreshed service layer’s first-render timing remains unmeasured.

### Policy map request ordering

For a cold raster toggle and background prefetch, CityPrompt now requests the fixed overview URL alongside the index. A test holding the first index unresolved observed zero image requests in the old implementation and one in the new implementation. Other maps continue to prefetch one at a time. The visible tile set starts fetching when the frustum identifies it, while the full overview remains on screen until all requested details are ready. The transit, geometry, policy map, prefetch and texture suites passed all 18 tests. The earlier native 21.88 s overview and 1.07 s warm figures predate this request-ordering change. The [December 9 controlled runs](#policy-map-loading-on-anderson) measured the complete map with the city loaded and while city tiles were streaming.

### Land Use Map Studio follow-up

All 53 tests in `ZoningStudyEditor.test.tsx`, `ZoningCatalogueCard.test.tsx` and `matching.test.ts` passed. The editor tests drew two districts, edited their captions and the first district independently, saved the proposal and reopened the returned layer. A second case drew two custom zones with different names and colours. The C-COR1 catalogue test initially rendered the same qualification twice for Inglewood Corner Merchants and logged duplicate React keys. It now renders that note once and keeps both section 777(2) links.

### Full community areas and profile inspection

The source regression initially cut a Census polygon at the search rectangle and discarded its detached island. The query now uses the same bounded search and preserves every source ring. Separate Three.js raycasts selected two communities, including an island and an interior point outside the search window. A hole and an outside point returned no community. The profile test opened two names in succession, checked the displayed counts, shares, source link, focus and Escape, and verified that unpublished ages stayed empty. All 33 tests across eight public-data, reference and policy suites passed.

A December 9 query to the official 2021 Census feed returned seven communities along the downtown river, with 1,835 source positions in 48,341 bytes for geometry, community identity and household population. Examples were Eau Claire at 1,875 and Sunnyside at 4,000 residents in private households. The application also requests the four published age bands. The [downtown browser trial](#site-feature-selection-and-transit) subsequently checked the two shared-boundary profiles on a saved copy. [City community Census data](https://data.calgary.ca/d/f9wk-wej9)

### Findings during the initial Phase 3 run

- The scratch compiler returned HTTP 422 with `family_not_found` for saved buildings before the Model Library was seeded. A finite batch of 11 already-published revisions was seeded into the scratch database and storage. Exact bytes and bindings passed verification. Two of the original three Anderson buildings then compiled at HTTP 200. One old validation model still needs its binding. See `phase3-library-seed.log` and `phase3-native-actions.json`.
- A direct visit to `/projects/new` resolved as a project ID and sent requests that returned HTTP 422. Creating via Projects → New Project worked for both sites. `phase3-project-new-direct-link.json`.
- The scratch readiness check returned HTTP 503. Database, Redis and storage checks were ready. Image worker, reference worker and starter assets were unavailable. The native Anderson run also recorded HTTP 503 from public-road context. Both hosted previews need a readiness and data check with their release configuration.
- All actual image calls in this walkthrough were free original 3D captures or UI checks. The usage log recorded zero paid images and zero paid videos.
