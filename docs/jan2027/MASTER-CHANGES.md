# Master change list — January 2027 classroom release

The single list of every requested change for the Urban Studies 451 release (term starts ~8 Jan 2027; code freeze 31 Dec 2026).
Each row points to the package item that holds the full instructions. **Update the Status column as work lands.**

Sources:
- **A**: Andrew's update list, 8 Dec 2026 (Site / Design / Present / Other)
- **F#**: former student's tool feedback (`UBST_Tool_Feedback.pdf`), numbered points 1–17. **C1–C3** are its closing sections.
- **L-B#**: Lux Modus tracker, Bugs sheet, rows in order (B1 = first bug). **L-E#**: Lux Modus tracker, Enhancements sheet.

Owner: **Codex** (desktop, with the live app, data, map key and LFS assets), **Andrew** (decision or approval), **Claude** (cloud; only where noted).
Status: `todo` · `in progress` · `done` · `needs Andrew` · `deferred`.

## Release plumbing

| ID | Change | Source | Package item | Owner | Status |
|---|---|---|---|---|---|
| M1 | Integration branch with catalogue-reconciliation, Lux and tender branches merged; 3 conflicts resolved | A | MERGE-ORDER steps 1–4 | Claude | **done** (`claude/jan2027-release`) |
| M2 | Regenerate `runtimeAssetManifest.json` with hydrated assets; production build + bundle budget; LFS-dependent tests | — | MERGE-ORDER step 5 | Codex | todo |
| M2b | Three tests already failing on their own source branches (not caused by the merge): `pickerHeroImages.test.tsx` (16 local-teaching-delivery heroes from catalogue-reconciliation have no registered placement), `automaticEntrance.test.ts` and `buildingEdgePlacement.test.ts` (building edge 0.3 m nearer the sidewalk since Lux commit `93c56f93` "Apply catalogue-driven junction rules at arbitrary crossing angles"). Decide whether the code or the test is right. | — | MERGE-ORDER step 5 | Codex | todo |
| M3 | Decide on leftover branches (five-building, claude-details-live, street-view-live) | A | MERGE-ORDER | Andrew | needs Andrew |
| M4 | Release process for Lux Modus: how updates flow from this repo to their platform | L-E2 | X3 | Codex + Andrew + Lux | todo |

## Site

| ID | Change | Source | Package item | Owner | Status |
|---|---|---|---|---|---|
| S1 | New order: Site Context / Land Use / Policy (both panels) | A | SITE S1 | Claude | **done** (`9aebc19b`): one shared SiteMenuSections for the Site step and the Map layers drawer; transit moved to Site Context; public data split into Demographic Data and City Data (S6 order) with the shared 4-layer cap. Street Typology slot waits for S3. Browser check by Codex |
| S2 | Street names (keep) | A | SITE S2 | Codex | todo |
| S3 | Street typology layer from City `CTP_CLASS` | A | SITE S3 | Claude + Codex | **part done** (`4b02693e`): "Street types" toggle under Street names (off by default, remembered per project in the browser); its own query to the same City service with `FULL_NAME,CTP_CLASS,ONE_WAY,BUILT_STATUS`, built streets only, same area as street names; lines coloured in 8 legend groups, hidden in renders with the other reference overlays; the inspector shows the exact class, the raw one-way value and a definition for the six classes the City's road classification page describes (checked 2026-12-08). Codex: CHECK blank `CTP_CLASS` frequency and `ONE_WAY` codes near Beltline, Stampede Park and a suburb; click card on lines (reference picking is points-only today); browser check |
| S4 | Calgary Transit moved from Policy to Site Context | A | SITE S4 | Claude | **done** with S1 (`9aebc19b`) |
| S5 | Demographic data (2021 Census, density, swappable vintage) | A, L-E3 | SITE S5 | Claude + Codex | **part done** (`d0fdb703`): when Community profiles is on, Demographic Data lists the communities in and around the site with population, age shares and density computed from the whole (unclipped) community polygon, with the whole-community caveat. Dataset id and vintage stay in one entry in `publicDatasets.ts`. Codex: CHECK one community against the City's profile page, density shading (optional), and the 2026 Census report-only checks |
| S5b | Community profile areas draw as broken lines (clipped edges), not areas | L-B8 | SITE S5 | Codex | todo |
| S6 | City data group, permit points by status | A | SITE S6 | Claude + Codex | **part done** (`45907887`): City Data lists datasets in the agreed order (with S1); building permits colour by `statuscurrent` (field checked on the portal) into Applied / Issued / Completed / Other with a legend; permits sharing an address point stack into one marker that lists them all. Codex: CHECK the real status values on a live site and adjust `permitStatusGroup` if any land in Other wrongly |
| S6b | Property assessment outlines draped up building faces; draw them on the ground | L-B7 | SITE S6b | Codex | todo |
| S6c | "Suburban growth and servicing" fails with 403 | L-B1 | SITE S6b | Codex | todo |
| S7 | Land Use Map click shows permitted/discretionary uses, height, setbacks | A | SITE S7 | Claude + Codex | **part done** (`5eb615c8`): clicking a district opens District rules first (height with section and note, permitted and discretionary uses linked to their sections, review caveats, bylaw link), with "Which catalogue buildings and parks fit?" one click away; draft-2025 zones keep their card. The uses shown are the catalogue-reviewed list, and the card says the bylaw lists more. Built-form rules now cover **all 17 scoped districts** (84 rules) in `districtBuiltForm.json`, each with its section, read from the online bylaw division pages on 2026-12-08 through an automated page reader (8 districts in `e882f264`, 9 more in `1c8062d9`), so **every number needs a human spot-check against the online bylaw before class**. Note: Council asked Administration to evaluate cutting R-CG maximum density from 75 to 60 units/ha (March 2026); recheck s.529 before class. CHECK result 2026-12-08: Bylaw 1P2007 is still in force (the new Zoning Bylaw is still in preparation), but Council's repeal of blanket rezoning reinstated the low-density districts effective 4 Aug 2026 (Bylaw 9P2026), and Bylaw 25P2026 changed R-CG rear-yard building rules. `districtRules.json` was reviewed 2026-10-05, after that date; confirm the R-CG and R-C rows against the current consolidation before adding built-form numbers |
| S8 | Land Use Map Studio rename + drawing controls; click a zone to edit vertices at any time | A, L-B5 | SITE S8 | Codex (Andrew confirms list) | todo. Rename done by Claude (`ec589568`): "Land Use Map Studio" in the panel, button and editor; Land Use Map heading too. Drawing controls remain |
| S9 | Policy maps load slowly / draw piece by piece | A | SITE S9 | Claude + Codex | **part done** (`fb13ffa0`): fix 1 (prefetch map.json + overview when the Policy section opens, `2bd46b9c`) and server fix 5 in `deployment/classroom/nginx.conf`: gzip for JSON/GeoJSON and a one-year immutable cache for the versioned `/policy-maps/` folders. Measured with nginx locally: 5A GeoJSON 6.79 MB → 1.70 MB, service routes 5.47 MB → 1.37 MB, ctp-1 map.json 40 KB → 9 KB. Lux needs the same change on their server (snippet in the commit). Finding: the policy-map `.webp` tiles are Git LFS files (the GeoJSON is not), so a host without LFS sync serves 132-byte pointers and the maps fail or half-load. Codex: frontend fixes 2–4 (fade-in of tiles, texture cache, vector worker) with before/after timings, and CHECK headers on cityprompt.ca and the Lux host |
| S10 | Explore more maps (Capital Projects etc.) | A | SITE S10 | Codex | todo |
| S11 | Site boundary: delete a vertex; opacity slider for the site/ground fill | L-B9, F2, L-E1 | SITE S11 | Claude | **done** (`8f4001c3`): click a boundary or ground-surface corner on the globe, then "Remove corner" or the Delete key; at least three corners stay, and the existing boundary check still runs on save. Opacity: **no action** (Andrew, 2026-12-08). The existing "Site boundary opacity" setting stays as it is. |
| S12 | GIS import (Shapefile/GeoJSON) made visible in Site; CAD (DXF) linework as stretch | L-E4 | SITE S12 | Claude | **done** (`ec589568`): "Import GIS layer (zipped Shapefile or GeoJSON)" at the end of Site Context; formats checked in `reference_import.py` (.zip shapefile, .geojson/.json). DXF linework stays a stretch for Codex |

## Design

| ID | Change | Source | Package item | Owner | Status |
|---|---|---|---|---|---|
| D1 | Ready buildings/parks/streets/details: trial, list for approval, publish | A | DESIGN D1 | Codex → Andrew | todo |
| D2 | Building categories in Land Use Bylaw language | A | DESIGN D2 | Claude → Andrew | **done, awaiting Andrew's wording** (`ab4182fe`, APPROVALS #8): picker categories and building group labels use bylaw terms, Mixed Use split from Multi-Residential, parkade shortcut renamed; ids unchanged; tests assert no tenure/"Towers" labels. Left for Codex: the `districtRules.json` spelling clean-up ("Post-secondary" vs "Post-Secondary", the three Brewery variants), because `buildingPrograms.json` must change in step with it and the bylaw spelling needs a CHECK |
| D3 | Streets by TAC class: Freeways, Arterials, Collectors, Local Roads, Special Roads | A | DESIGN D3 | Claude | **done** (`fa06b1d4`): classes, Freeways group, grouped tiles, tests. Still to do (Codex): TAC + Calgary class line on each street card; browser check |
| D3a | Street cross-section builder; variable widths; swap trees/fixtures in street types | A, F3, F6 | DESIGN D3a | Codex | todo |
| D3b | Intersections fixed | A | DESIGN D3b | Codex | todo |
| D3c | Bridges need ramps; bridge ends at different elevations | A, F14 | DESIGN D3c | Codex | todo. Source research started: `research/D3C-BRIDGE-RAMP-RULES.md` |
| D3d | Consistent picker images for buildings | A | DESIGN D3d | Codex → Andrew | todo |
| D3e | Reference images for every building (used in rendering) | A | DESIGN D3e | Codex → Andrew | todo |
| D4 | Import more file types (OBJ, FBX, 3DM done on Lux branch; add GLTF, DAE, PLY) | A, C1, L-E4 | DESIGN D4 | Claude + Codex | **part done** (`9961f248`): building import now also takes self-contained `.gltf` and Collada `.dae` (SketchUp's direct export), converted to GLB in the browser; Collada uses its own unit and up axis; glTF needing separate .bin or texture files is refused with a clear message. Tested with generated files. PLY skipped (not a building format). Codex: real-file checks for all six formats (Rhino mm, Z-up OBJ, a SketchUp DAE), `check-budget`, and `.wasm` served as application/wasm |
| D5 | Ground surface stands out from boundary; asphalt texture matches alley street; copy/paste ground surfaces; custom texture upload (stretch) | A, F7, F7a, L-B3 | DESIGN D5 | Claude + Codex | **part done** (`7badbfda`): new ground surfaces start "unassigned" with a cyan hatch that is kept out of renders, "Choose a finish" in the panel, and a Design notice with "Use grass for all"; development-area colour now #0891B2. Codex: asphalt matching the alley street, copy/paste, custom texture (stretch), browser check |
| D6 | People and animals render as blobs | A | DESIGN D6 | Codex → Andrew | todo |
| D7 | Remove "Render this view" from Design | A | DESIGN D7 | Claude | **done** (`ea542717`): tour and e2e updated. Browser check by Codex |
| D8 | Export: DXF, GeoJSON, GLB, plus SVG/PDF plan for Illustrator | A, F16, L-E5 | DESIGN D8 | Claude + Codex | **part done** (`5ca6a394`): Design "Export" downloads a ZIP with DXF (R12, layers per zone type), GeoJSON (WGS84) and an SVG plan with Illustrator layers, on Calgary 3TM, UTM 11N or local metres; projection checked against pyproj within 1 cm; DXF opens in ezdxf. Codex: GLB and PDF, then open the DXF in AutoCAD/Rhino and the SVG in Illustrator |
| D9 | Moving an object near others throws off its rotation; add numeric X/Y and rotation inputs | L-B2 | DESIGN D9 | Claude | **done** (`e2149b3b`). Root cause: `snapBuildingMove` re-faced any building with an automatic entrance to the nearest street on every drag step. Moves now keep rotation; the entrance route retargets from the moved footprint. The object panel gains "Move by an exact distance" (east/north metres) next to the existing rotation field. Browser check by Codex |
| D10 | Pathway curve tool will not allow vertices closer than ~30 m | F4 | DESIGN D10 | Claude | **done** (`6005fd6b`): walking and cycling routes allow vertices min(width, max(3 m, width/4)) apart; roads keep the section-width rule. Browser check by Codex |
| D11 | Map cleanup tool can do big damage on a misclick; needs confirm + obvious Undo + automatic version | F13 | DESIGN D11 | Claude | **done** (`0727bb09`): confirm step with box size, Undo in the panel and a 15 s toast, an automatic project version whenever a change hides more of the map, and a plain explanation. Browser check by Codex |
| D12 | Existing 3D buildings do not hide (mask) design objects behind them | L-B4 | DESIGN D12 | Codex | todo |
| D13 | More Calgary buildings, art and icons | F15 | backlog | Andrew | deferred |

## Present and other

| ID | Change | Source | Package item | Owner | Status |
|---|---|---|---|---|---|
| P1 | Render must match the on-screen view (panel covers part of the view today) | A | PRESENT P1 | Codex | todo |
| P2 | Archetype wiring: references for parks/streets experiment | A | PRESENT P2 | Codex → Andrew | todo |
| P3 | Render panel like Street View panel; fewer steps in the Street View render pop-up | A, L-B6 | PRESENT P3 | Codex | todo |
| P4 | Plan map legend: similar, uneditable colours; duplicate entries; uneditable labels | F9 | PRESENT P4 | Claude + Codex | **part done** (`8610b25c`): the 2D plan-map legend (`ZoneLegend.tsx`, the only map legend) showed one row per object; it now shows one row per label and colour with a count ("Local street ×3"). Codex: distinct palette or patterns (don't edit the protected `archetypeShadeMap.ts`; map colours at the legend instead), editable/hideable labels, category toggles |
| P5 | Render credits: free 3D view export shown first; class credit policy | C2 | PRESENT P5 | Andrew (+ Codex UI) | needs Andrew |
| V1 | Video: fix route controls; clear "map your own route" instructions; paid video on/off | A, F5 | PRESENT V1 | Codex + Andrew | needs Andrew |
| R1 | Share (most important), versions, save-as copy, teammate banner; presentation link clearly view-only | A, F16 | PRESENT R1 | Claude + Codex | **mostly done** (`bdc67777`, `63ef0a41`): migration 034 `project_versions`; Versions button beside Share (save named version, list with who/when, restore with automatic backup first, owner-only delete, save as copy that opens); teammate-change notice from a light `/activity` poll every 25 s; automatic versions once a day when an editor opens the project and before deleting an imported layer (`6052fe3c`); 409 edit conflicts now read as a teammate change with Reload; at the cap, the oldest automatic backups make room. Codex: run migration 034 on a real database, two-browser test, and check that the presentation link is clearly view-only |
| R2 | Planning report fails ("could not be saved or loaded"); PDF button does nothing; overview + value + bylaw flags | A, F10, F11 | PRESENT R2 | Codex (+ Claude part) | todo. Claude added FAR, units/ha and open-space share to the overview (`6f80b94d`). Step 1 (reproduce the failure) still needs a real host: first check that migration 029 `student_reports` is applied there, since a missing table gives exactly the generic "could not be saved or loaded" message. Indicative value and bylaw flags remain. **Value method finding (2026-12-08):** City assessment dataset `4ur7-wsgc` has assessed value, land area, property type and land-use designation, but **no building floor area**, so the package's "proposal floor area × median value per m² of floor area" cannot be computed from it. Options for Andrew: (a) land-based: median assessed value per m² of land for nearby parcels with the same land-use district as each proposed study zone (needs S8 study zones); (b) drop the value estimate for January. Don't build either until Andrew picks. **Existing flags (found 2026-12-08):** the report request already carries client-built comparisons (`studentReports/planComparisons.ts`, `policyMapEvidence.ts`): use (permitted/discretionary) and height against the Land Use Map Studio district, and LAP Urban Form alignment, each with sources. Don't rebuild these; extend them with setbacks/coverage (after S7 data) and parking (after a CHECK). The "non-functional" step remains the priority. **Parking CHECK (2026-12-08, sources: calgary.ca business-parking page, parking requirements summary sheet, 2025 amendments page):** minimum motor-vehicle parking for non-residential uses has been removed from 1P2007; residential minimums remain (Multi-Residential was significantly reduced in 2022); Bylaw 48P2025 cut Class 1 bike parking for Multi-Residential from 1.0 to 0.5 stalls per unit. So a parking flag should be residential-only and cite the current Part 3 Division 6 section numbers, which still need reading from the online bylaw. The draft Zoning Bylaw proposes open-option parking; it is not in force. **Ruled out (2026-12-08):** report evidence from all 10 local area plans fits the backend request limits (excerpt, title, section, page, Calgary-only URLs), and `_policy_sources` returns an empty list rather than failing when Urban DNA or policy documents are missing. So start the reproduction with the database (migration 029) and the browser console/network |
| H1 | Help updated at the end to show the workflow (+ GPU tip) | A, F1 | PRESENT H1 | Codex | todo |

## Cross-cutting

| ID | Change | Source | Package item | Owner | Status |
|---|---|---|---|---|---|
| X1 | Error messages disappear too fast; keep them until read | F17 | PRESENT X1 | Claude | **done** (`330aab13`): 12 s errors, close button, no duplicates. Browser check by Codex |
| X2 | App unusable on integrated GPU; detect and advise (high-performance GPU, lower 3D detail) | F1 | PRESENT X2 | Claude + Codex | **part done** (`71ad37ff`): the globe reads the GPU name and samples frame rate once per visit; on software drawing or under 20 frames/s it shows a one-time tip with "Use Economy 3D detail" and graphics-card steps (`gpuAdvice.tsx`). Codex: put `GpuSteps` in Help (H1) and test on an integrated-GPU laptop |
| X3 | Lux Modus release process (GitHub updates, LFS, migrations, seeding) | L-E2 | PRESENT X3 | Codex + Andrew + Lux | todo |

## Feedback noted, no code change

- **F8** Policy overlays: strong positive ("might be the underdog in this whole software"). Keep them prominent. S9 makes them faster.
- **F12** Review Ground: positive. Keep.
- **C3** Polished AI images can outshine better plans. Teaching point for Andrew. The planning report (R2) and versions (R1)
  help keep the focus on the plan itself.
- General: usable without instruction; one walkthrough lecture would be enough. H1 supports that.
