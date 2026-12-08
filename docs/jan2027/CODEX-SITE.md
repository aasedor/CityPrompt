# CODEX PACKAGE — SITE menu update (January 2027 classroom release)

Prepared 2026-12-08 against `deployment-version` @ `1f59c31f` (PR #55).
Owner: Andrew Sedor. Target: deployment-ready before the Urban Studies 451 term starts (~8 Jan 2027).
Code freeze for this package: **Fri 2026-12-31**, so Lux Modus has a week to pull and test.

---

## 0. Setup and rules (read first)

1. Read `AGENTS.md` and `CLAUDE.md` before editing. `main` is frozen; `deployment-version` is the only working branch.
2. `git fetch origin && git switch -c codex/jan2027-site origin/claude/jan2027-release`. The release branch already contains the
   three merged feature branches (see `MERGE-ORDER.md`). Line numbers below were taken on `deployment-version` and may have shifted a little.
3. This package is **Site menu only**. Do not touch Design or Present features, the building/street/park catalogues,
   or the compiler. Do not touch these protected files: `promptAssembler.ts`, `archetypeShadeMap.ts`, `clipRenderToZones()`.
4. No new paid services or API keys. All data below is City of Calgary open data (Open Government Licence – City of Calgary)
   or already-bundled snapshots.
5. Every map overlay added here must stay out of AI renders and Direct 3D captures. Follow the existing pattern
   (`DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA`, "Labels stay out of renders").
6. Commit one item at a time (S1, S2…), each with its narrow Vitest file(s) passing. Run `npm run type-check` and
   `npm run check-budget` (from `frontend/`) before every commit that changes production TypeScript.
7. Do not push. Andrew reviews and opens the PR to `deployment-version`.
8. Where this package says **CHECK**, verify the fact against the live source before building on it, and write
   what you found in the commit message. If a check fails, stop that item and report; do not substitute data.

### Where the Site menu lives today

| Piece | File | Notes |
|---|---|---|
| Site step panel (student workflow) | `frontend/src/features/projects/ProjectViewPage.tsx` ~L1293–1309 | Two `<details>` blocks: **Site Context** and **Policy**, then `ZoningStudyPanel` |
| "Map layers" side drawer | same file ~L1401–1410 | Renders the same panels in a different order. **Must match the new order too.** |
| Street names | `features/referenceLayers/StreetNamesControl.tsx`, `streetNames.ts`, `useStreetNames.ts` | Queries City ArcGIS `Street_Centreline/FeatureServer/0` with `outFields=FULL_NAME,BUILT_STATUS` |
| Land-use map (existing zoning) | `features/referenceLayers/ZoningLabelsControls.tsx`, `useZoningLabels.ts`, `zoningLabels.ts` | Click → `inspectZoningLegend` (ProjectViewPage ~L351) → catalogue matches |
| District rules data | `features/zoningCatalogue/districtRules.json` | 68 districts: permitted/discretionary uses with bylaw sections + height. **No setbacks, FAR or coverage.** Reviewed 2026-10-05 |
| Zoning map studio | `features/referenceLayers/ZoningStudyPanel.tsx`, `ZoningStudyEditor.tsx`, `useStudyMapDrawing.ts`, `zoningStudy.ts` | Draw polygons on globe or in 2D SVG corner editor; undo/redo |
| Optional public data | `features/publicData/publicDatasets.ts`, `publicData.ts`, `PublicDataLayersPanel.tsx`, `usePublicDataLayers.ts` | 11 Socrata datasets, max 4 layers on, ≤4 km² + 250 m buffer |
| Site assessment | `features/referenceLayers/SiteAssessmentPanel.tsx` | Assessed values inside the boundary |
| LAPs | `features/policyPlans/LocalAreaPlanPanel.tsx`, `useLocalAreaPolicy.ts`, `policyPlans/data/*.json` | 9 local plans bundled |
| MDP / CTP / Calgary Plan / Transit | `features/policyPlans/CityPolicyMapsPanel.tsx`, `useCityPolicyMaps.ts`, `GlobeCityPolicyMaps.tsx`, `citywidePlans.ts`, `transportVectors.ts` | Transit is the `'TRANSIT'` group inside the policy panel |
| Policy map assets | `frontend/public/policy-maps/citywide-2026-v1/*` (raster tiles, Git LFS) and `public/policy-maps/transport-vectors-v1/*.geojson` | See S9 for sizes |

---

## S1. New Site menu order (structure only)

Rebuild the Site step into three collapsible sections, in this exact order, in **both** the Site step panel and the
Map layers drawer:

```
Site Context
  1. Street Names            (S2: exists)
  2. Street Typology         (S3: new)
  3. Calgary Transit         (S4: moved from Policy)
  4. Demographic Data        (S5: regrouped from public data)
  5. City Data               (S6: regrouped from public data, + Site assessment)
Land Use
  6. Land Use Map            (S7: existing map, new click card)
  7. Land Use Map Studio     (S8: renamed "Zoning map studio", drawing controls updated)
Policy
  8. Local Area Plans (LAPs) (no functional change)
  9. MDP                     (S9: load fix)
 10. CTP                     (S9: load fix)
 11. Calgary Plan            (S9: load fix)
 12. More maps               (S10: exploration, no code by default)
```

- Site Context open by default; Land Use and Policy closed.
- Keep the existing 4-layer public-data cap and its message. It applies across S4 to S6 public data overlays.
- Keep each subsection's existing source/vintage/limits text. Don't remove caveats.
- `PublicDataLayersPanel` currently renders every dataset in one list. Split it into a filtered component
  (e.g. `<PublicDataGroup ids={[...]}/>`) that S5 and S6 reuse. Keep one shared `usePublicDataLayers` state so the cap still works.

**Done when:** both locations show the order above; every control that existed before is still reachable; nothing
appears twice in one location; existing Vitest for these panels passes (update selectors, not behaviour); a new
test asserts the section order.

---

## S2. Street Names: no functional change

Keep as item 1. Only check that it still works in its new position.

---

## S3. Street Typology (new)

**Data: CHECKED 2026-12-08.** The same City service the app already queries for street names,
`https://services1.arcgis.com/AVP60cs0Q9PEA8rH/ArcGIS/rest/services/Street_Centreline/FeatureServer/0`, has a
`CTP_CLASS` field (text). It also has `ONE_WAY`, `STREET_TYPE`, `PLAN_STATUS` and `OWNERSHIP`. Distinct `CTP_CLASS` values:

> Access Route, Activity Center Street, Arterial Street, Collector, Historic Road Allowance, Industrial Arterial,
> Industrial Street, Lanes (Alleys), Local Arterial, Neighbourhood Boulevard, Parkway, PedestrianBridge,
> Primary Collector, Residential Street, Skeletal Road, Urban Boulevard

(CHECK for null/blank values and how common they are near a few test sites: Beltline, Stampede Park, a suburb.)

Build:
- New toggle **"Street types"** under Street Names, off by default. Draw lines (`BUILT_STATUS = 'BUILT'`) coloured by class,
  with the same bbox and record limits as street names. Reuse one fetch for both if practical: add `CTP_CLASS,ONE_WAY`
  to `outFields` and keep one query key. If the shared fetch makes street names slower, use two queries.
- Legend groups (keep it readable; about 7 swatches): Skeletal Road · Arterial (Arterial, Industrial Arterial, Local Arterial,
  Urban Boulevard, Parkway) · Collector (Primary Collector, Collector, Neighbourhood Boulevard) · Activity Centre Street ·
  Residential Street · Industrial Street · Lanes · Other (Access Route, Historic Road Allowance, PedestrianBridge, blank).
  The click card shows the exact City class, not the group.
- Click a line to show: street name, CTP class, one-way (Y/N), and a one-line plain-language definition of the class with a link
  to the City's road classification page (`https://www.calgary.ca/planning/transportation/road-classification.html`).
  Write definitions only from that page. Leave out any class it doesn't define.
- Lines render above the ground and below design objects, and are excluded from renders.

**Done when:** toggling shows coloured centrelines near the site within ~2 s; legend matches what's drawn; click card works;
renders and captures contain no typology lines; tests cover the class→group mapping (including blanks) and the query fields.

---

## S4. Calgary Transit: move from Policy to Site Context

Today the routes and stops are the `'TRANSIT'` group in `CityPolicyMapsPanel` (ids `service-routes`, `service-stops`),
backed by `useCityPolicyMaps` and `public/policy-maps/transport-vectors-v1/service-routes.geojson` (5.5 MB) and
`service-stops.geojson` (2.3 MB), snapshot retrieved 2026-10-08 from City datasets `hpnd-riq4` (routes) and `muzh-c9qc` (stops).

Build:
- Render the transit controls (route picker, stops, opacity, legend, "Legend & meaning") as item 3 in Site Context.
  Remove the TRANSIT group from the Policy panel. MDP/CTP Primary Transit Network maps stay in Policy. They are policy, not service.
- Keep state in `useCityPolicyMaps` or extract a `useTransitService` hook. Either way, **saved browser preferences under
  `cityprompt:city-policy:v1:<projectId>` must keep working**. A student who had routes on keeps them on.
- Clip to the site: draw only routes and stops intersecting the site bbox + 1 km by default, with a "Show citywide" option.
  This also helps S9's performance work.
- **CHECK** whether Calgary Transit published service changes after 2026-09-30. If it did, regenerate the snapshot with the
  same script that made it, `tools/policy_maps/fetch_transit_service.py` (record the exact command), and update the vintage text.

**Done when:** transit appears only in Site Context; old preferences restore; picking a route still filters; clicking a stop lists
its routes; first draw near a site is visibly faster than today (measure and note numbers in the commit).

---

## S5. Demographic Data

**CHECKED:** this already exists as public dataset `community` (`f9wk-wej9`, "Community profiles: population", 2021 Census,
private households): population and four age bands, by community polygon.

Build:
- Own subsection "Demographic Data" containing that dataset.
- **Geometry recommendation: polygons (community boundaries).** Show a summary card for the community or communities the site
  sits in: name, population, age bands as %, and **population density** (people/km², computed from the polygon area, labelled
  "computed"). Optional fill shading of neighbouring communities by density, with a 5-step legend.
- Keep the existing caveat that values describe the whole community, not the site.
- Make the vintage swappable. The 2026 Census publishes population and dwelling counts **10 Feb 2027** and age **5 May 2027**,
  mid-term. Put the dataset id and vintage in one place so the swap is a data change, not a code change. Do not add 2026 data now.
- **CHECK** (report only, don't build): whether the City publishes 2026 community-level counts on data.calgary.ca, and whether
  the 2019 Civic Census by-community dataset is still on the portal (could give a population trend later).

**Done when:** summary card shows correct numbers for a test site (compare against the City's community profile page for
that community); density is computed correctly in a unit test; caveat text present.

---

## S6. City Data (building permits and the rest)

**CHECKED:** these already exist in `publicDatasets.ts`. Move them into a "City Data" subsection, in this order:
building permits (`c2es-76ed`), development permits (`6933-unw5`), property assessments (`4ur7-wsgc`), historic resources
(`99yf-6c5u`), public trees (`tfs4-3wwa`), tree canopy 2022 (`mn2n-4z98`), community services (`x34e-bcjz`), schools (`fd9t-tdn2`),
water mains (`w6h9-w33i`), suburban growth (`2icx-iwek`). Put `SiteAssessmentPanel` at the end of City Data.

Geometry recommendation (Andrew asked whether to use points or polygons). Use what the source publishes; don't convert:

| Dataset | Use | Why |
|---|---|---|
| Building permits | **Points** | Source is address points. Polygons would need a parcel join that the open data doesn't do reliably (multi-parcel and condo permits). On click, optionally highlight the assessment parcel under the point if one is already loaded. |
| Development permits | **Points** | Same reason |
| Assessments | Polygons (parcels) | Already parcel polygons |
| Historic resources, services, schools, trees | Points | Source geometry |
| Canopy, growth areas | Polygons | Source geometry |
| Water mains | Lines | Source geometry |

Improve permit points for class use:
- Colour by status (applied / issued / completed / other). Show the status legend.
- Where points overlap at one address, draw one marker with a count and list them in the click card.

**Done when:** City Data lists datasets in the order above; permit colours match the legend; overlapping-address points stack;
existing publicData tests pass; a new test covers status→colour mapping.

---

## S7. Land Use Map: click shows the district's rules

Today clicking a zoning area opens catalogue matches ("explore permitted and discretionary catalogue buildings and parks").
Andrew wants the click to show the **district's rules**: permitted uses, discretionary uses, setbacks and so on.

Build:
- Rename the panel heading to **"Land Use Map"**.
- Clicking a district opens a **District card** first:
  1. Designation + full name + land-use class colour (from `calgaryBylawCatalogue.json`).
  2. **Permitted uses** and **Discretionary uses**, from `districtRules.json`, each linked to its bylaw section.
     Keep existing `review` notes as a small caveat under the use.
  3. **Height** from `districtRules.json` (keep its note text and mode: mapped/contextual/unlimited).
  4. **Built form rules** (new data, see below): front, side and rear setbacks, max parcel coverage and/or FAR,
     min landscaped area if the district has one.
  5. "Open in Land Use Bylaw 1P2007" link (the district's `source`).
  6. Button: **"Which catalogue buildings and parks fit?"** opens the existing catalogue-match view.
- Draft-2025 study zones keep their existing card.
- The "Hide policy maps to inspect zoning beneath them" problem: if a policy map is on top, a click should still reach the
  zoning area when the policy layer has no feature there. If that isn't simple, show a one-line hint. Don't rework picking.

**New data: built form rules.**
- Add a `builtForm` object per district to `districtRules.json` (or a sibling file `districtBuiltForm.json`), each value with
  `{ value, unit, section, note? }`. **Every number must cite its Bylaw 1P2007 section.** No section, no number.
- Scope for January: the districts a student site is most likely to hit. R-C1, R-C2, R-CG, R-G, M-CG, M-C1, M-C2, M-H1,
  MU-1, MU-2, C-N1, C-N2, C-COR1, C-COR2, CC-X, CC-MH, S-SPR. All other districts show "See the bylaw for built form rules"
  with the link.
- Many setbacks are contextual (e.g. "the average of the adjacent front setbacks"). Store the rule text, not a made-up number.
- Mark the file `reviewedAt` and `scope` the same way `districtRules.json` does. Add a test that every built-form value has a section.
- **CHECK** that Bylaw 1P2007 is still the bylaw in force for these districts on the date you work (Calgary has a draft
  replacement bylaw). If anything has changed, stop and report.

**Done when:** clicking any district opens the District card; for the 17 scoped districts, setbacks and coverage/FAR show with
section links; the catalogue view is one click away; tests pass.

---

## S8. Land Use Map Studio: rename, update drawing controls

Rename "Zoning map studio" to **"Land Use Map Studio"** everywhere visible (panel heading, button, editor title).
Keep component names if renaming would churn many files.

Drawing control updates, in priority order. **Andrew may revise this list. If he has, his list wins.**
1. **Rezone an existing parcel.** In Proposed mode, add "Rezone a parcel": click an existing City zoning area inside the site
   and assign it a new district, without redrawing. The zone copies that area's outline, clipped to the site.
2. **On-map editing after drawing.** Today corners can only be dragged in the 2D corner editor. Add vertex drag on the
   globe for a selected study zone, reusing the globe's existing vertex handles if possible.
3. **While drawing:** show Undo last corner, Finish and Cancel buttons on the map (not only keyboard Enter/Esc), and a
   live corner count. Touch-friendly targets (≥44 px).
4. **Snapping:** snap new corners to the site boundary and to existing study-zone corners and edges within ~1.5 m screen-scaled.
5. **Split a zone** with a drawn line (lower priority; cut if time runs short).

Keep clipping to the site boundary, the 128-corner limit, undo/redo history, save/recovery behaviour and SVG/PNG export
unchanged.

**Done when:** a student can make a proposed land-use map for their site by rezoning parcels only, by drawing, or both; every
new control works with mouse and touch; existing `zoningStudy` tests pass; new tests cover parcel→study-zone conversion and
snapping.

---

## S9. Policy maps (MDP, CTP, Calgary Plan): fix slow, piecemeal drawing

Symptom (Andrew): instead of appearing, the maps load slowly and get "drawn on" piece by piece.

Probable causes from the code (confirm by measuring before changing anything):
- **Waterfall.** `useCityPolicyMaps` fetches `map.json` (~44 KB) and only after that does `RasterMap` request
  `overview.webp` (0.4–0.8 MB). Nothing shows until the overview decodes.
- **Tile-by-tile swap.** Each map has 55–64 detail tiles (2–4.4 MB per map). `RasterMap` checks visibility every 0.25 s in
  `useFrame`, and each visible tile over 240 px loads its own texture and swaps mesh/material when it arrives. That is the
  "drawing on" effect.
- **No reuse.** Textures are disposed on unmount, so toggling a map off and on decodes and uploads everything again.
- **Large vectors.** CTP Map 1 (5A) loads `5a.geojson` at 6.8 MB, and is parsed and turned into geometry on the main thread.
- **Server.** `deployment/classroom/nginx.conf` sets `max-age=3600` on webp/json, has **no gzip**, and `.geojson` falls through
  to `location /` without cache headers. **CHECK** the actual response headers on the production host and on the Lux Modus host.
- **Lux Modus host.** `LUXMODUS_HANDOFF.md` says their copy's LFS asset sync was blocked (26 Oct 2026). If the webp tiles there
  are LFS pointer text, the maps will fail or half-load. **CHECK** and report. Don't change their repo.

Fixes (do what the measurements support):
1. Start fetching `map.json` + `overview.webp` for MDP, CTP and Calgary Plan when the Policy section is opened, not when a map is ticked.
2. Draw the overview immediately for the whole extent. Load visible detail tiles in parallel (nearest first, about 6 at a time) and
   **fade them in together**, or hold them until the visible set is ready, so they don't pop in one by one.
3. Decode off the main thread (`ImageBitmapLoader` / `createImageBitmap`) and keep an LRU texture cache (e.g. 64 MB) across toggles.
4. Vectors: clip to site bbox + 2 km and simplify in a Web Worker before building geometry; keep "Show citywide" as an option.
5. Server: enable gzip/brotli for `application/json`, `application/geo+json` and `.geojson`. Because asset paths are versioned
   (`citywide-2026-v1`, `transport-vectors-v1`), use `Cache-Control: public, max-age=31536000, immutable` for `/policy-maps/`.

**Done when** (record before/after numbers in the commit, Chrome DevTools, "Fast 4G" throttling, cache disabled for cold):
- Cold: overview of a ticked MDP/CTP/Calgary Plan map visible in **≤ 1.5 s**; full detail at site zoom in **≤ 4 s**.
- Warm (second toggle): visible in **≤ 300 ms**.
- No visible tile-by-tile patchwork at site zoom.
- 5A vector map interactive in ≤ 2 s near a site.

---

## S10. More maps: exploration only

Write `docs/SITE_DATA_CANDIDATES_2026-12.md`. **Don't build any of these** unless Andrew approves.
For each candidate give: source URL, owner, geometry, update frequency, licence, whether a browser bbox query returns
GeoJSON with CORS (test it), typical record count and size near a site, and a one-line teaching value.

Start with:
- **Calgary Capital Projects Map** (`https://www.calgary.ca/planning/projects/capital-projects-map.html`). It's a pilot with a
  limited set of projects and shows budget, timeline and a status colour. Find the feature service behind its web map.
- **Capital Works** (`https://gis.calgary.ca/arcgis/rest/services/pub_Roads/Capital_Works/MapServer`). Current calendar year only;
  points, lines and polygons; includes utility providers. Note: `gis.calgary.ca` is a new host for this app.
- Posted speed limits, traffic volumes (flow map), flood hazard areas, Calgary bikeways, Main Streets areas.

Recommend the top 3 for a planning class and estimate effort for each.

---

## S6b. Fix public-data overlays that draw wrongly (Lux tracker)

Both from Lux Modus testers, with screenshots in their tracker:
- **Property assessment outlines climb up building faces** (L-B7). Parcel outlines are draped over the Google 3D tiles, so they run up and
  over buildings as vertical orange squiggles. Draw public-data polygons and lines **on the ground plane at terrain height** (the same
  ground the site boundary uses), not on the tile surface. A light fill at ground level reads better than outlines alone.
- **Community profile areas show as broken lines** (L-B8, belongs to S5). Areas larger than the nearby window are clipped to it, and
  only some edges remain. Clip polygons as polygons (keep a filled area), and say "area continues beyond this view" in the card.
- **"Suburban growth and servicing" returns HTTP 403** (L-B1). CHECK whether the City dataset `2icx-iwek` moved, became private or was
  replaced. Switch to the replacement if there is one. Otherwise remove the layer and note it. Don't leave a layer that always errors.

**Done when:** the three cases are fixed or removed, with before/after screenshots from the same sites the testers used (downtown site for
assessments; Anderson / Macleod Trail site for growth).

## S11. Site boundary: delete vertices; ground fill opacity

- **Delete a vertex** on the site boundary (L-B9): select a corner and press Delete, or use a small "remove corner" button. Keep at least three corners.
  Apply the same to other editable polygons if they share the code (`features/pickPlace/boundaryEdit.ts`).
- **Opacity slider for the site/ground fill** (F2, L-E1). Students can't see the basemap and existing infrastructure under the green
  site fill. Add a fill opacity slider (0–100%, default today's value) next to the boundary controls. It changes the Design view only,
  never a render capture.

**Done when:** a corner can be removed with mouse and touch; the slider works and persists per project per browser; captures are unchanged.

## S12. GIS import: make it visible in Site

Shapefile import already exists (`ShapefileImportButton`, shown only in the Map layers drawer, `ProjectViewPage.tsx` ~L1424), with
reference-layer import in `features/referenceLayers/ReferenceImportButton.tsx`. Testers asked for Shapefile, GeoJSON and CAD import (L-E4)
and didn't find it.
- Add "Import GIS layer" at the end of Site Context. CHECK and list the accepted formats (zipped Shapefile, GeoJSON) in the button text.
- Stretch: DXF **linework** import as a reference layer (2D lines/polygons, with a units and coordinate-system choice). Skip it if it
  risks the freeze.

## Lux Modus impact

Lux Modus hosts a copy of CityPrompt (see `LUXMODUS_HANDOFF.md`: target repo `beemanbesh/2D-Maps2`, handoff branches).
- S1–S8 are frontend-only and use City hosts the app already calls. **No impact on their integration** beyond a normal pull.
- S9 server fixes (gzip, cache headers) must be applied on **their** web server too, or their students still get slow maps.
  Write the exact config change in the PR description for Andrew to send to them.
- S10 would add a new external host (`gis.calgary.ca`) if built later. Flag it to them if they have a CSP or allowlist.
- The tile assets are Git LFS. Their LFS sync was blocked as of 26 Oct. This needs resolving before their release, whatever this package does.

## Branch conflicts

The three feature branches are already merged on `claude/jan2027-release`, so the old conflict notes no longer apply.

## Branch conflicts (historical)

`proposed-Lux-local-trial` and `claude/building-resize-pilot` also edit `ProjectViewPage.tsx` (Lux near L340/L1360/L1480;
resize near L450/L1432). They don't overlap S1's lines today, but rebase this branch after those merge. No other open branch
touches `referenceLayers/`, `policyPlans/` or `publicData/`.

## Final check before handing back

- [ ] Items S1–S9 committed separately; S10 doc committed
- [ ] `npm run type-check`, touched Vitest files, `npm run check-budget` pass
- [ ] Renders/captures checked for absence of S3/S4/S6 overlays
- [ ] Before/after load numbers for S9 in the commit message
- [ ] Every CHECK result written down (commit messages or `docs/SITE_DATA_CANDIDATES_2026-12.md`)
- [ ] `git status --short` clean apart from intended files; nothing pushed
