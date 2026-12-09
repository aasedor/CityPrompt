# CODEX PACKAGE — DESIGN menu update (January 2027 classroom release)

Prepared 2026-12-08 against `deployment-version` @ `1f59c31f` (PR #55), with branch tips as of that date.
Owner: Andrew Sedor. Target: deployment-ready before the Urban Studies 451 term starts (~8 Jan 2027).
Code freeze for this package: **Thu 2026-12-31**. Lux Modus needs the last week to pull and test.

---

## 0. Setup and rules (read first)

1. Read `AGENTS.md` and `CLAUDE.md`. For any building/park/street asset work also read `docs/BUILDING_CATALOGUE_WORKFLOW.md`,
   `docs/ARCHETYPE_RUNTIME_INTEGRATION.md` and `docs/RLASM_LATEST_METHOD.md`. `main` is frozen; `deployment-version` is the
   only working branch.
2. **Start from `origin/claude/jan2027-release`.** Claude has already merged `catalogue-reconciliation-local-trial`,
   `proposed-Lux-local-trial` and `claude/tender-albattani-fsnp50` there and resolved the three conflicts (see `MERGE-ORDER.md`).
   `git switch -c codex/jan2027-design origin/claude/jan2027-release`. Do MERGE-ORDER step 5 (hydrated checks) first.
3. Protected files: do not edit `promptAssembler.ts`, `archetypeShadeMap.ts` or `clipRenderToZones()`. **Exception:**
   `claude/tender-albattani-fsnp50` already changes `frontend/src/data/archetypeShadeMap.ts`. Bring that change in exactly as
   committed and list it in the PR for Andrew's review. Do not edit it further.
4. **Paid renders:** any check that needs a paid AI image or video must ask Andrew first, state the count, and stay within the
   budget he gives. The free direct-capture preview is not a verified AI render. Don't describe it as one.
5. **Approvals are Andrew's.** Never fill in `approval` in a promotion package or flip an asset to published/ready yourself. Prepare
   everything up to that point and list what needs his sign-off.
6. One item per commit (or per small group of commits). Run narrow Vitest/pytest for what you touched, `npm run type-check`,
   `npm run check-budget`, and `python -m tools.catalogue_promotion check` when catalogue entries change. Don't push.

---

## D1. Buildings, parks and streets: bring in what is ready

Inventory taken 2026-12-08. "Review" = independent architectural-clay review on file. "Trial" = the 8-point local student trial in
the promotion package (`catalogue_card`, `exact_variant`, `ground_contact`, `small_and_large_plot`, `rotation`, `save_reload`,
`close_and_occluded_capture`, `no_console_errors`).

### Buildings: 11 RLASM clay pilots on `claude/tender-albattani-fsnp50`

All 11 have a **passing latest independent review (no unresolved P0/P1)**. **None has a recorded trial or Andrew's approval yet.**

| Pilot folder (`tools/…`) | Candidate | Archetype / variant |
|---|---|---|
| `catalogue_laneway_house_pilot` | laneway-garden-studio-clay-v007 | Vancouver Laneway House / Garage Suite |
| `catalogue_vancouver_special_pilot` | vancouver-special-1970s-clay-v006 | Vancouver Special / Original 1970s |
| `catalogue_mile_end_triplex_pilot` | mile-end-cafe-triplex-clay-v006 | Mile End Cultural Triplex / Cafe Ground Floor |
| `catalogue_crescent_terrace_pilot` | crescent-terrace-bath-stone-clay-v006 | London Crescent Terrace / Bath Stone Grand |
| `catalogue_brick_main_street_pilot` | brick-main-street-victorian-clay-v006 | Historical Brick Main Street / Victorian Polychrome |
| `catalogue_junction_loft_pilot` | junction-red-brick-loft-clay-v004 | Junction Converted Industrial Loft / Classic Red-Brick |
| `catalogue_plus15_concrete_pilot` | plus15-brutalist-concrete-office-clay-v006 | Calgary +15 Connected Tower / Brutalist Concrete Office |
| `catalogue_concert_hall_pilot` | concert-timber-acoustic-clay-v009 | Concert Hall (Modern) / Timber Acoustic |
| `catalogue_light_rail_stop_pilot` | light-rail-stop-steel-glass-clay-v002 | Urban Light Rail Stop / Steel & Glass Shelter |
| `catalogue_silo_cluster_pilot` | silo-cluster-clay-v006 | Heavy Industrial / Silo Cluster |
| `catalogue_ski_slope_plant_pilot` | wte-ski-slope-clay-v010 | Waste-to-Energy Plant / Ski Slope WtE |

For each one, in the order above (housing first, since that's what students reach for):
1. `python -m tools.catalogue_promotion trial <package> ` (dry run), then `--apply`.
2. Run the local student trial per `BUILDING_CATALOGUE_WORKFLOW.md` §3 and fill in `trial` truthfully. Use free capture only.
3. Stop. Add the building to `docs/jan2027/APPROVALS.md` with its trial result and screenshots, and leave `approval`
   empty. **Andrew approves in that doc**. Then run §4 (`prepare --apply`, `check`, seeding dry-run) for the approved ones only.
4. Where `human_decisions` holds a Gate A ruling (concert hall, silo cluster, ski-slope plant, crescent, laneway), keep it. It is Andrew's.

Note: the Model Library **seeding** step writes to a database and object storage. Do the production seed for Andrew's host only when
he gives the credentials. Write the exact seed commands for the Lux Modus host in the approvals doc (see Lux section).

### Parks: 13 native parks on `claude/tender-albattani-fsnp50`

Stormwater Pond & Pathway Loop, plus park batches 1–4 (`docs/PARK_BATCH_1..4_*.md`): Prairie Bowl Skate Park, Parkour &
Calisthenics Yard, Walled Memorial Garden, Community Ball Diamond, Community Track & Field, Village Green Cricket, Calgary
Prairie Plaza, Clover Neighbourhood Park, Prairie Sports Complex, Creekside Mini Golf, Boulder Block Park, Prairie Pollinator Meadow.
They are registered `status: pilot`, the **same status as all 40 parks already live**, so they appear like the existing ones once merged.
Check each with the runtime review in `seed/classroom-parks/*/runtime-review.md`. List any that fail in the approvals doc and leave them out.

Also on `catalogue-reconciliation-local-trial`: verified GPT Work parks with authored grade and fixed states, park entrance/placement
fixes, and matched reference images for building picker cards. Bring these in per `MERGE-ORDER.md`.

### Streets

- `claude/tender-albattani-fsnp50`: Stephen Avenue pedestrian mall, median LRT avenue, LRT right-of-way, high-speed rail line.
  They are registered `status: candidate`, which is **not shown to students**. Runtime reviews are on file. Put them in the approvals doc;
  flip to `pilot` only for the ones Andrew approves.
- `proposed-Lux-local-trial`: the street cross-section builder and the intersection fixes. These have their own items: **D3a** and **D3b**.

### Details (feeds D6)

`claude/tender-albattani-fsnp50` adds about 270 local detail models (prairie plants, Calgary street/lane/yard details, winter city,
wildlife, transit, construction, ranch, seasonal patio pieces, painted and district barriers, e-scooter corral). Bring them in, but see
D6 before deciding how animals and people appear in renders.

**Done when:** the integrated branch passes CI (`catalogue_promotion check`, Vitest, type-check, bundle budget), and
`docs/jan2027/APPROVALS.md` lists every asset above with status (trialled / passed / failed / needs Andrew).

---

## D2. Building categories: use the Land Use Bylaw's language

Andrew: keep terms consistent with Calgary's Land Use Bylaw 1P2007. A building category should name a **building form or use the bylaw
defines**, not a tenure. Example: "Apartment" describes tenancy; the bylaw says *Multi-Residential Development*.

Where it lives:
- Browsing categories: `frontend/src/features/pickPlace/pickerCategories.ts` (`PICKER_CATEGORIES`)
- Group labels and notes: `frontend/src/features/calgaryCatalogue/guide.ts` (`group(...)` calls; `BUILDING_TYPES`, `BUILDING_OVERRIDES`)
- Bylaw use names already in the repo (source of truth for wording): `frontend/src/features/zoningCatalogue/districtRules.json`

**Change labels only.** Keep every `id`/`groupId` stable so saved projects and tests don't break.

Draft mapping (Andrew confirms the wording before merge. Put it in the approvals doc):

| Current picker label | Proposed label (bylaw term) | Groups |
|---|---|---|
| Low density | **Single Detached & Semi-detached Dwellings** | detached, two_home |
| Townhomes & rowhouses | **Rowhouse Buildings & Townhouses** | ground_housing |
| Apartments & mixed use | **Multi-Residential Development** (low and mid-rise) | apartments |
| *(was inside the above)* | **Mixed Use** (homes over commercial) | mixed |
| Towers | **Multi-Residential Development: High-Rise** | towers |
| Shops & workplaces | **Retail, Office & Hotel** | shops, offices, hotels |
| Civic & culture | **Civic, Education & Recreation** | civic |
| Industry & infrastructure | **Industrial, Utilities & Transit** (Andrew, 9 Dec: transit stations live here) | industry, indoor_food, infrastructure, building_other |
| Parkades | **Parking Structures** | parkades |

Group labels in `guide.ts` follow the same rule: "Detached homes" → "Single Detached Dwellings"; "Duplexes & semi-detached homes" →
"Semi-detached & Duplex Dwellings"; "Rowhouses & townhomes" → "Rowhouse Buildings & Townhouses"; "Apartments" → "Multi-Residential
Development"; "Residential towers" → "Multi-Residential: High-Rise". Notes may keep plain-language explanations after the bylaw term.

**CHECK** before using each term: confirm it appears as a defined use or district name in the current online Land Use Bylaw. That covers
"Backyard Suite" for the laneway house, "Parking Structure" vs the bylaw's own parking use name, and "Cottage Housing Cluster".
If a term isn't in the bylaw, keep the plain-language label and note it.

Also clean the duplicate spellings in `districtRules.json` uses: "Single-Detached Dwelling" vs "Single Detached Dwelling",
"Post-secondary" vs "Post-Secondary Learning Institution", and the three "Brewery, Winery…" variants. Use the bylaw's spelling.

**Done when:** no student-facing building category or group label uses "Apartment(s)" or "Towers"; all ids unchanged; picker and
guide tests updated; a test asserts every building choice still lands in exactly one category.

---

## D3. Street categories: TAC roadway classification

Classify roadways by the Transportation Association of Canada (TAC) functional classes, using Andrew's five groups:
**Freeways · Arterials · Collectors · Local Roads · Special Roads.**

TAC's urban hierarchy is freeway, expressway, major/minor arterial, collector, local and public lane. Fold these into the five groups:

| Group | Includes (TAC) | Current repo street groups / ids that move here |
|---|---|---|
| **Freeways** | Freeway, Expressway | `highway_freeway`, `calgary_skeletal` (both currently `arterial`, which is wrong) |
| **Arterials** | Major and minor arterial | `arterial` group: `arterial_boulevard`, `downtown_thoroughfare`, `calgary_arterial*`, `calgary_urban_boulevard` |
| **Collectors** | Collector (major/minor) | `collector` group: `collector_road`, `calgary_collector*` |
| **Local Roads** | Local, public lane | `local` and `alley` groups (lanes appear as a subsection "Lanes & alleys") |
| **Special Roads** | Roads defined by a special function, not traffic volume | `transit` (LRT, BRT, Stephen Ave transit mall), `active` (pedestrian/shared streets, cycle routes), `bridges` |

Not roadway classes, so keep them as a separate tab after the five: **"Intersections & street elements"** (`intersection`,
`calming`). Keep `street_other` (global inspiration) inside the class it functions as; put unclassifiable ones at the end of Special Roads
with an "inspiration" badge. Keep the draft "Street Manual" items as a badge/filter, not a sixth class.

Where: `PICKER_CATEGORIES` street entries in `pickerCategories.ts`; `STREET_OVERRIDES` and the street fall-through in
`classifyCalgaryAsset()` in `guide.ts`. Add a `tacClass` to each street classification and show it on the card,
e.g. "TAC: Collector · Calgary: Neighbourhood Boulevard". The Calgary term matches the Site menu's Street Typology layer.

**Done when:** every street choice maps to exactly one of the five classes or the elements tab (test enforces it); freeway/skeletal are
under Freeways; the card shows the TAC class.

---

## D3a. Street cross-section builder (bring in from `proposed-Lux-local-trial`)

Built on the Lux branch (Dec 1–2 commits: "Build editable mid-block street cross-sections" through "Measure furnishing footprints and
control their placement along a street"). Main files: `features/pickPlace/CustomSectionEditor.tsx`, `SectionStudy.tsx`,
`StreetSectionDrawing.tsx`, `ProjectStreetDesigns.tsx`, `BlockStationPicker.tsx`, `customStreetSection.ts`, `sectionBlockMesh.ts`,
`streetComponentDrag.ts`, `furnishingLayout.ts`, `sectionStreetKitDetails.json`, `calgaryPlanting.ts`.

It **does reach production**: it opens from `PlacementPalette` (custom street) and `StreetRoutePanel` (edit a placed street). It is not
behind `import.meta.env.DEV`.

Do:
1. Bring it in per `MERGE-ORDER.md`. Hand-merge `streetSectionProfiles.ts` (conflicts with tender).
2. Lazy-load the editor (it adds about 2,000 lines). Keep `npm run check-budget` green.
3. Student trial on empty land: start from a preset → change lane widths (check the outlying-width warning) → add, swap and stretch
   components → drag furnishings → native planting at young/mature scale → save → compare two designs → export → place on the map →
   reload the project. Confirm every model in `sectionStreetKitDetails.json` loads in a production build (real file, not an LFS pointer).
4. Record results in the approvals doc.

**Done when:** the trial passes in a production build; the editor's tests from the Lux branch pass on the integrated branch.

---

## D3b. Intersections (bring in from `proposed-Lux-local-trial`)

The fixes are on the Lux branch: "Join authored corridors at T and four-way intersections on long routes", "Apply catalogue-driven
junction rules at arbitrary crossing angles", "Fit street junction surfaces to their drawn angles", "Align skewed crosswalks with clear
walking bands", "Add metric per-corner curb return study", "Build editable 3D curb returns, corner clearance previews and protected
arterial crossings", "Render verified street furniture outside junction footprints". Main production files:
`components/viewer/globe/streetJunctionGeometry.ts` (+357 lines), `streetCornerReturn.ts`, `StreetCornerEditor.tsx`
(mounted in `GlobeStreetDetailLayer.tsx`), `catalogueJunctionPolicy`, `features/pickPlace/StreetJunctionPreview.tsx`.

Development-only on that branch, and staying that way: the test harness `frontend/src/trials/junctions/*`,
`/four-way-trials.html` ("Open intersection study" link), and the **full at-grade street catalogue** (`LocalStreetTrials.ts`,
used only when `import.meta.env.DEV`). Students won't see these in production. **Andrew decides** (approvals doc) whether any
of the extra at-grade streets should become student-visible after D3 classification.

Test matrix (production build, record screenshots):
- T junction and four-way at 90°, plus skewed at 60° and 45°, plus a curved collector.
- Pairings local/local, local/collector, collector/arterial, arterial/arterial (including a protected arterial crossing).
- Check: no gaps or overlaps in the junction surface, no z-fighting, crosswalks aligned to the walking bands, curb returns editable per
  corner, furniture kept outside the junction footprint.
- Regression: a project saved before this change with T-corner settings loads unchanged.

**Done when:** the matrix passes; the junction tests from the Lux branch pass on the integrated branch.

---

## D3c. Bridges: add on/off ramps (approaches) so bridges connect to streets and paths

Problem (Andrew): most bridges are long flat structures with no way to connect to the surrounding roads or paths.

What the data shows. The 10 released bridges are in `frontend/src/data/nativeBridgeRelease.json` / `nativeBridgePilots.json`, and
`approachM` is the length of the ramp or stair down to grade:

| Bridge (variant id) | Traffic | Deck height | Approach today |
|---|---|---:|---|
| `timber_covered_bridge_route_v1` | walk | 3.45 m | stairs, 6.3 m each end |
| `planted_green_bridge_route_v1` | walk | 6 m | stairs, 10.5 m each end |
| `cable_stayed_cycle_ring_route_v1` | cycle | 6.6 m | ring ramps (`ring_ramp_left/right`) |
| `tied_arch_shared_bridge_route_v1` | walk | 3.32 m | **none** |
| `weathering_steel_v_footbridge_route_v1` | walk | 7 m | **none** |
| `swooping_cycle_flyover_route_v1` | cycle | 6.2 m | **none** |
| `steel_truss_road_bridge_route_v1` | road | 5 m | **none** |
| `stone_arch_road_bridge_route_v1` | road | 11 m | **none** |
| `brick_arch_viaduct_route_v1` | rail | 8.4 m | **none** |
| `rail_through_truss_route_v1` | rail | 13.05 m | **none** |

Seven bridges end in mid-air. `modularBridgeConnectionProblem` (`features/pickPlace/modularBridgeConnections.ts`) tells students
"Routes may meet at its endpoints", but those endpoints are 3–13 m above the ground.

Build: **procedural approaches**, generated per bridge end as part of the route rather than as new authored GLBs:
1. **Grade rules in one config file** (`bridgeApproachRules.ts`), per traffic kind: max grade, landing interval/length for walk and cycle
   ramps, and whether stairs are offered as well. **CHECK:** take every value from City of Calgary design guidance or TAC, and cite the
   document and section in a comment. Don't invent numbers. If a value can't be sourced, stop and list it for Andrew.
2. **Approach types:** road and rail get an embankment ramp carrying the bridge's own deck section down to grade, with retaining walls
   or sloped sides. Walk and cycle get a ramp with landings at the configured interval, plus optional stairs.
3. **Bank-to-bank case:** if the ground at an end is already near deck height (e.g. a valley edge), shorten or drop that approach.
   Use the same terrain sampling the app already uses for display.
4. **Drawing:** while drawing a bridge, show the full footprint including both approaches and their lengths. The ramp **foot** is the
   connection point: streets and paths snap to it, and `modularBridgeConnectionProblem` / route validation accept connections there.
5. **Capture:** approaches are captured as `street` (same role as the bridge deck), so renders treat them as part of the route.
6. Don't change the existing stairs on the timber and planted bridges, or the cycle-ring ramps. Add ramps as an option where
   accessibility needs them.
7. **Release gating:** bridges only mount in production through `nativeBridgeRelease.json` entries with human approval. Approaches
   must not change existing release receipts. If a receipt has to change, prepare it and put it in the approvals doc for Andrew.

Order: walk and cycle bridges first (most used in class), then road, then rail. **Fallback if not done by the freeze:** hide the bridges
that still have no approach from the student picker for January (flag, no deletion). Note it in the approvals doc.

**Done when:** every bridge still shown to students can be drawn so a street or path connects at ground level at both ends; approach
length = deck height ÷ configured grade (+ landings), unit-tested; save/reload keeps the approaches; captures show them.

---

## D3d. Building picker images: one consistent look

Today's building cards come from mixed sources. `frontend/src/data/catalogueHeroImages.json` (211 curated overrides) currently has
94 archetype reference images (photoreal `variant_N.png`), 59 "classroom-hero" street renders (`.webp`), 9 validation heroes,
3 generated clay picker cards, and about 46 from assorted folders (`claude-20261023`, `neighbourhood-five`, `final-*`, per-street folders).
`features/pickPlace/pickerHeroImages.ts` adds legacy overrides, and anything not listed falls back to the runtime thumbnail
(a technical model preview). `catalogue-reconciliation-local-trial` already starts fixing this ("Use matched reference images for
building picker cards"). Build on it.

Do:
1. **Audit (free):** a script that lists every building choice students can pick (`CANONICAL_CHOICES` and classroom choices) with the card
   image it resolves to and that image's source type. Output a CSV and a contact sheet (thumbnails grouped by source) to
   `docs/picker-audit/`.
2. **Andrew picks the house style** from the contact sheet (approvals doc). Default if he doesn't choose: **the exact variant's front
   reference image**, the same image the renderer receives (see D3e), so the card matches what students will get in a render.
3. **Normalize:** one aspect ratio and size, consistent crop (building centred, ground line in the lower third), same colour grade, no
   text or watermarks, WebP within a set byte limit. Generate derivatives with a script and keep the originals.
4. No paid image generation without Andrew's approval. Gaps in reference images are handled by D3e.

**Done when:** every student-pickable building card comes from the chosen style; a test fails if a building choice falls back to the
runtime thumbnail or to a path outside the chosen set.

---

## D3e. Reference images for every building (they're used in rendering)

How rendering uses them: `collectDirect3DArchetypeReferences` (`components/viewer/globe/direct3dArchetypeReferences.ts`, called from
`GlobeAIRenderPanel.tsx`) sends up to 8 reference images (7 for Gemini) for buildings visible in the capture. The backend puts them in the
prompt as labelled images (`archetype_references`, `backend/app/services/direct_3d_render.py` ~L4246). For each building it uses, in
order: the exact variant's elevation image → the variant thumbnail → the parent's elevation image → the archetype thumbnail.
**If none resolves, or the fetch fails, that building is silently skipped**, and the render gets no guidance for it.

Coverage today (`frontend/src/data/archetypeReferenceAvailability.json`): buildings 251 available, **229 complete, 23 incomplete**.
Open spaces (130) and streets (115) are complete. Incomplete buildings: adaptive_reuse_warehouse_lofts, alpine_mixed_use_lodge,
boutique_hotel_tower, civic_classical_building, classic_brownstone_streetwall, coastal_breezeway_mixed_use, contemporary_midrise,
contemporary_townhouse_courtyard, custom_contextual_experiment, custom_prompt_ready_archetype, detached_contemporary_infill,
london_heritage_mansion_block (5 missing), mediterranean_arcade_mixed_use, minimalist_courtyard_block, minimalist_infill_townhouse,
modern_glass_office_institutional, modernist_civic_block, monumental_courthouse_axis, monumental_museum_axis, parisian_boulevard_corner,
transit_podium_residential, vernacular_courtyard_housing, victorian_heritage_avenue (1 missing each unless noted).

Do:
1. **Audit (free):** for every student-pickable building, resolve the URL the renderer would actually use and check it on a
   **production build**: the file exists, is a real image (not an LFS pointer), and is not the generic archetype fallback when an exact variant
   image should exist. Output `docs/picker-audit/render-references.csv` (same audit script as D3d).
2. **Gaps:** for each building with no usable reference, list the missing view(s) in the approvals doc with two options: (a) generate the
   missing views with the repo's existing reference-image pipeline (**paid; Andrew approves count and budget**), or (b) hide that variant
   from the student picker for January. Don't create references any other way.
3. New buildings from D1 must pass this audit before Andrew approves them. Their promotion packages already lock front/oblique/top references.
4. Imported and user-generated buildings have no catalogue reference. Confirm the render still works (geometry-only for that building), and
   show "No reference image: render follows the 3D shape only" in the render panel.
5. Add a CI test: every published, student-pickable building resolves to an existing reference image.

**Done when:** the audit shows zero gaps for student-pickable buildings (or each gap is hidden by Andrew's decision); the CI test is in place.

---

## D4. Import: multiple file types (bring in from `proposed-Lux-local-trial`)

Already built in commit `25e314bfa` ("Import OBJ, FBX and Rhino building meshes through the project model library"), merged on that
branch in `47e5c0e11`. It converts **OBJ, FBX and Rhino 3DM** to GLB in the browser (`frontend/src/features/pickPlace/buildingModelImport.ts`),
keeps the 50 MB cap, handles units (Rhino/FBX file units) and Y/Z-up, and tells SketchUp users to export FBX/OBJ.

Do:
1. Bring it in per `MERGE-ORDER.md` (with the rest of the Lux branch).
2. Test with one real file of each type, including a Rhino file in millimetres and a Z-up OBJ. Check scale against a known dimension.
3. Check that the lazily-loaded `rhino3dm.wasm` doesn't break `npm run check-budget` (it should be a separate lazy asset) and that
   the production server serves `.wasm` as `application/wasm`.
4. Small additions if trivial with existing three.js loaders: **single-file `.gltf`** (embedded buffers) and **`.dae` (Collada)**,
   which SketchUp exports directly. Skip anything that needs external texture files.

**Done when:** all listed formats import at the right scale and orientation; error messages are clear for unsupported, oversized or
mesh-less files; tests from `25e314bfa` pass on the integrated branch.

---

## D5. Ground surface: make it stand out from the site boundary

Cause: the site boundary is amber `#F59E0B` and the ground-surface zone type (`development_area`) is yellow-brown `#C8A02A`
(`frontend/src/types/index.ts`, `ZONE_TYPE_CONFIG`). While drawing, and in the outline afterwards, the two read as the same colour.
The default finish is `grass` (`ProjectViewPage.tsx` ~L1319, `features/groundSurfaces/groundSurfaces.ts`).

Do:
1. Give `development_area` a colour that contrasts with the boundary and the existing palette. Suggested: cyan `#0891B2` outline,
   used for both the drawing preview and the selected outline. Check contrast against satellite/3D tiles in light and snow scenes.
2. Add a default finish **"Unassigned (choose a finish)"**: a high-contrast diagonal hatch (cyan on white) in the Design view, so a new
   surface clearly stands out until the student picks a finish in the Surface finish menu (`GroundSurfacePanel.tsx`). New ground
   surfaces start as Unassigned instead of Grass.
3. Renders: an Unassigned surface must never reach an AI render as a hatch. In the capture it renders as grass, and the Present step
   shows a notice listing unassigned surfaces with "Choose finishes" and "Use grass for all". Reuse the existing landscape-refresh notice pattern.
4. Existing saved surfaces keep their finish. Only new surfaces default to Unassigned.

**Done when:** a new surface is unmistakable against the boundary from aerial and low views; the finish can be changed from the menu as
before; no hatch appears in a capture; tests cover the default and the render fallback.

---

## D6. Add details: people and animals render as blobs

Andrew's experience: placed people come out as blobs or "mutant" figures, and so do animals. The render-time **"Add people"** option
gives much better people, and can be directed in text ("people standing at the store entrance"). He's unsure whether placed people are needed.

What the code shows (verify before changing anything):
- All placed details share one capture identity: `PROJECT_DETAILS_CAPTURE_USER_DATA` in
  `frontend/src/components/viewer/globe/direct3dCapture.ts` sets `instance_id: 'project-details'`, `semantic_class: 'landscape'`.
  People, animals, benches and plants are all "landscape" to the renderer.
- The backend finishing step keeps spatial detail from the source capture and takes only tone from the provider ("every spatial detail stays
  source-owned", `backend/app/services/direct_3d_render.py` ~L1315 onward, per-role masks in `_finish_role_masks`). A low-poly figure
  stays a low-poly figure.
- The animals are simple builder models. For example `detail-yyc-mule-deer` is one mesh, 1,032 triangles, one flat colour
  (`detailCatalogueExtras.json` on the tender branch). Nothing tells the model "this is a deer", so it can't fix the shape.
- `backend/app/services/render_fidelity.py`: with Add people off, the prompt says not to add people, and it tells the model to keep
  captured entourage. So the model preserves the blobs.
- `people_actions.py` passes saved actions (standing, sitting…) as text, but there is no equivalent for animals.

Recommended direction (matches the Add people behaviour that already works). **Treat placed people and animals as instructions,
not geometry**:
1. New capture role `figure` for people and animal details. Keep other details as `landscape`.
2. In the source capture, draw figures as soft, flat ground markers (or hide them) instead of their low-poly meshes. Send a structured
   inventory instead: for each figure, its species/type, action, approximate screen position, and count ("2 people sitting, lower left by the
   café; 1 mule deer standing, centre-right on the grass").
3. In the finishing step, let the provider's detail through inside `figure` masks (dilated slightly). Don't force source-owned detail there.
4. Keep "Add people" as the quick option in Present. Placed people become the way to *direct* where people go.

Do it in two steps so Andrew can decide early:
- **Step A (diagnosis, free):** capture three test scenes (people only, animals only, mixed) with the free preview. Confirm the capture
  role and what the finishing step does to those pixels. Write up in `docs/FIGURE_RENDER_DIAGNOSIS_2026-12.md`.
- **Step B (fix):** implement 1–4. Validate with at most **6 paid renders**, only after Andrew approves the spend.
- **Fallback if Step B isn't ready by the freeze:** hide the People and Wildlife categories in Add details for the January release
  (feature flag, no deletion) and steer students to Add people in Present. Document this in the approvals doc.

**Done when:** in the 3 test scenes, placed people and animals render as recognisable figures in roughly the placed spots, with
nothing added that wasn't placed (when Add people is off); or the fallback is in place and documented.

---

## D7. Remove "Render this view" from the Design page

The button is in the Design toolbar's `bottomSlot` in `frontend/src/features/projects/ProjectViewPage.tsx` (~L1384–1388,
`data-tour="ai-render-btn"`). It only switches to Present, which already has its own "Render this view" panel.

Do: remove the button and keep the save status in that slot. Update the onboarding tour step that targets `[data-tour="ai-render-btn"]`
(`frontend/src/components/viewer/OnboardingTour.tsx` ~L64) to point at the Present step in the workflow nav (`data-tour="workflow-present"`).
Keep the Present panel unchanged.

**Done when:** no render button in Design; the tour still walks to rendering via Present; tour tests updated.

---

## D8. Export (new): project to CAD/GIS/3D files

**CHECKED:** nothing in the repo or open branches does CAD/GIS/3D project export. Existing exports are images, video, PDF reports, the
zoning-study SVG/PNG and (Lux branch) street-section export.

Licence constraint: Google's Map Tiles policies prohibit exporting or extracting Google Maps content. They allow overlaying your own 3D
objects only if those objects aren't extracted or derived from Photorealistic 3D Tiles. So **an export contains only the student's
authored design**. No Google tile geometry or textures, and no terrain heights sampled from the tiles. Use a flat datum (z = 0 at the site),
or City open-data elevations if they're already used, and say so in the export's readme.

Build an **"Export project"** menu in Design, client-side, lazy-loaded (bundle budget):
1. **DXF (2D plan, for AutoCAD/Rhino/SketchUp)**: layers `SITE_BOUNDARY`, `BUILDINGS` (footprints), `STREETS` (centrelines + edges if
   available), `PARKS`, `GROUND_SURFACES`, `LAND_USE_STUDY`, `LABELS`. Metric. Coordinates in **NAD83(CSRS) / UTM zone 11N**, with a
   "local origin at site centre" option. Write R12/R2000 ASCII DXF directly (small, no dependency) or use a small MIT library if justified.
2. **GeoJSON (for QGIS/ArcGIS)**: every site zone with its properties (type, district, height, floors, finish), WGS84.
3. **GLB (3D, for Rhino/SketchUp/Blender)**: the authored buildings, parks, streets and details as placed, in metres, y-up, origin at
   site centre. Use three's `GLTFExporter` (already used by the importer). Optional **OBJ** via `OBJExporter`.
4. A `README.txt` in a ZIP with all of the above: project name, date, CRS/origin, units, what's included and what's excluded (Google
   context), and the licence line for any City data included.

Out of scope for January (note in the doc): IFC, native SketchUp `.skp`, DWG.

**Done when:** a test project exports a ZIP that opens cleanly in QGIS (GeoJSON), AutoCAD or LibreCAD (DXF, correct scale and position
at a known Calgary coordinate), and Blender or Rhino (GLB, correct scale); unit tests cover the coordinate transform (compare against a
known UTM point) and DXF layer structure; no Google tile data in any output.

---

## D4 additions (feedback)

Add **`.ply`** meshes to the importer (three's `PLYLoader`), as well as `.gltf` and `.dae` (C1: students learn Blender, Rhino, SketchUp,
Revit, AutoCAD, ArcGIS Pro, Lumion). PLY point clouds, such as LiDAR scans, are **not** buildings. If a PLY has no faces, say "Point clouds
aren't supported as buildings yet" and stop. Lux Modus is a LiDAR company, so ask Andrew whether point-cloud context is a later feature.

## D5 additions (feedback)

- **Asphalt must match the alley street's asphalt** (F7a): use the same texture and tone for the ground-surface "Asphalt" finish as the
  alley street typology, so scenes join without a visible seam.
- **Copy/paste ground surfaces** (L-B3): Ctrl+C / Ctrl+V and the toolbar Copy/Paste don't work for ground surfaces. Make them work like
  other objects (paste offset a few metres, keep the finish).
- Stretch: **custom ground texture upload** (F7), JPG/PNG/TIFF up to a few MB, tiled at a chosen real-world size, stored with the project.
  Only if time allows. Otherwise put it in the backlog.

## D8 addition (feedback)

Add a **vector plan export for Illustrator** (F16, L-E5): SVG and PDF of the plan (site boundary, zones, streets, labels) at a chosen
scale, with layers/groups named like the DXF layers so students can restyle the linework.

## D9. Move and rotate precision

Lux tracker L-B2: near other objects, rotating works, but any axial move "completely throws off the rotation", so students alternate move,
rotate, move, rotate. Find why a move changes rotation near collisions (likely snapping or collision resolution re-deriving the heading).
Fix it so **a move never changes rotation**. Add **numeric inputs** in the object panel for X/Y offset (metres, relative to current
position or site origin) and rotation (degrees). **Done when:** a test moves a rotated object next to another and its rotation is unchanged;
the numeric fields round-trip through save/reload.

## D10. Pathway curves: minimum vertex spacing

Student feedback F4: the curve tool on pathways won't accept vertices closer than about 30 m, which makes curves very hard. Find the
spacing rule (route/curve validation for paths, e.g. in `streetRoutePolicy.ts` / `utils/roadGeometry.ts` / pick-place street drawing). Allow
much tighter spacing for walking and cycling paths: a few metres, derived from the path's width and the minimum turning radius for
its type. Keep vehicle streets' rules. **Done when:** a path with a 5 m vertex spacing curve can be drawn and saved; tests cover both path and street limits.

## D11. Map cleanup tool: make it safe

Student feedback F13: "Map cleanup" (`components/viewer/globe/MapCleanupControls.tsx`, `mapCleanup.ts`, `MapCleanupPreview.tsx`) can
remove a lot with one misclick, and the only recovery is Ctrl+Z, which is lost on refresh. Do all three:
1. A confirmation step showing what will be removed (count + preview highlight) before it applies.
2. An **obvious Undo button** in a toast/banner after it runs, lasting at least 15 s.
3. An **automatic version** before it runs (uses R1's versions; if R1 isn't in yet, store a snapshot the same way undo/redo does).
Also add a one-line explanation of what the tool does for students who haven't used 3D boundary boxes in CAD.

## D12. Existing 3D buildings should hide design objects behind them

Lux tracker L-B4 (screenshots): proposal objects show through the Google 3D buildings in front of them, so a site behind a tower looks
like it floats in front. Check depth testing between proposal layers and the tile renderer (`TileStencilPatcher.tsx`, the
`community_3d_mask_existing_tiles` path, render order and `depthTest` on proposal materials). Proposal geometry must be **hidden by
existing buildings in front of it** in the Design view and in captures, except deliberate overlays (labels, handles, selection outlines).
**Done when:** the two tester viewpoints, with a site behind a downtown tower, show correct occlusion, and a capture matches the screen.

## Lux Modus impact

Lux Modus hosts a copy (`LUXMODUS_HANDOFF.md`: repo `beemanbesh/2D-Maps2`).
- **D1 is the big one.** New buildings, parks, streets and details need (a) their **Git LFS** files on Lux's copy, where LFS sync was
  blocked as of 26 Oct, and (b) **Model Library database rows and storage objects seeded on their host**. The handoff note says a Git
  transfer does not create these. Write the exact seed and verify commands for their host in the approvals doc.
- D4: serve `rhino3dm.wasm` with `application/wasm`. If their host sets a Content Security Policy, it must allow WebAssembly
  (`'wasm-unsafe-eval'`).
- D6 changes the render request (`figure` role, figure inventory). If Lux calls CityPrompt's render API from their own front end,
  they need to know. Otherwise it's internal.
- D3a/D3d/D3e: street-kit models, picker images and reference images are Git LFS files. They're missing on Lux's copy until
  LFS sync works there. The D3e audit must be run against **their** deployed build too.
- D3c: if any bridge release receipt changes, their copy needs the updated `nativeBridgeRelease.json` and module files.
- D2, D3, D3b, D5, D7, D8 are frontend-only; normal pull.

## Not in this package (ask Andrew)

- `claude/building-resize-pilot` (stretch/"Shape freely" for catalogue buildings) is 32 commits behind and conflicts in three files.
  Andrew raised building shaping as a product issue in November but didn't list it here. Don't integrate unless he adds it.

## Final check before handing back

- [ ] D1–D8 (including D3a–D3e) committed in order on the integrated branch; nothing pushed
- [ ] `docs/picker-audit/` contact sheet + render-reference CSV produced; Andrew's style choice recorded
- [ ] `docs/jan2027/APPROVALS.md` lists every asset, label change (D2) and decision (D6) needing Andrew
- [ ] No `approval` fields filled; no asset flipped to published/ready without Andrew
- [ ] Paid renders used: count and cost recorded (0 unless Andrew approved)
- [ ] CI: type-check, Vitest, `check-budget`, `catalogue_promotion check`, touched pytest files
