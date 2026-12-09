# January 2027 classroom release test report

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
| D3b | Partial pass | 86 focused tests passed. Production browser junction matrix remains. |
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
