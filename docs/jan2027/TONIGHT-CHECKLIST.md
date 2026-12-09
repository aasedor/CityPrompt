# Tonight: quick hands-on check of what Claude built

About 45 minutes on `claude/jan2027-release`, before handing the branch to Codex. This is a smoke test, not the full TEST-PLAN.
Note each result next to its line (✓ / ✗ + what you saw). Anything ✗ goes to Codex as a bug with the item ID.

## 0. Start (10 min)

1. `git fetch origin && git switch -c claude/jan2027-release --track origin/claude/jan2027-release` (or `git switch` if you have it).
2. `git lfs pull` (needed for 3D models and policy-map images).
3. Backend: `alembic upgrade head`. It must reach **034_project_versions** (new table for versions).
4. Frontend: `npm ci && npm run generate:runtime-assets` (the runtime manifest was merged by hand in the cloud), then `npm run dev`.
5. Open a test project on localhost:5174. Keep DevTools open on Console.

## 1. Site (10 min)

- [ ] **S1** The Site step shows **Site Context**, then **Land Use**, then **Policy**. Only Site Context is open. The Map layers drawer shows the same order.
- [ ] **S4/S1** Calgary Transit is under Site Context, not Policy.
- [ ] **S3** Turn on **Street types**. Streets near the site show in coloured lines with a legend, and "What the classes mean" opens.
- [ ] **S5** In **Demographic Data**, tick Community profiles. A card lists nearby communities with population, age shares and people/km².
- [ ] **S6** In **City Data**, tick Building permits. Points are coloured by status with a legend, and addresses with several permits show "+N more".
- [ ] **S7** Turn on the Land Use Map and click a district. The card opens on **District rules** (height, uses; setbacks and coverage for R-CG, R-G, M-CG, M-C1, M-C2, M-H1, MU-1, MU-2). Spot-check two numbers against the bylaw. "Which catalogue buildings and parks fit?" still works.
- [ ] **S8** The studio is called **Land Use Map Studio**.
- [ ] **S9** Open Policy, then tick an MDP map. The overview should appear quickly (fuller fix is Codex's).
- [ ] **S11** Click a site boundary corner. **Remove corner** appears, and the Delete key also works. You can't go below 3 corners.
- [ ] **S12** **Import GIS layer (zipped Shapefile or GeoJSON)** is at the end of Site Context and imports a test file.

## 2. Design (10 min)

- [ ] **D2** The building picker categories read in bylaw terms (Multi-Residential Development, Mixed Use, …). Decide on the wording: APPROVALS #8.
- [ ] **D3** Street categories are Freeways / Arterials / Collectors / Local Roads / Special Roads.
- [ ] **D4** Import a SketchUp **.dae** (and a .gltf if you have one). The size should look right.
- [ ] **D5** Draw a new ground surface. It shows a cyan hatch until you choose a finish, and the Design notice offers "Use grass for all".
- [ ] **D7** There's no "Render this view" in Design.
- [ ] **D8** **Export** downloads a ZIP. Open the DXF in AutoCAD/Rhino and the SVG in Illustrator. Check the layers and the scale.
- [ ] **D9** Rotate a house, then drag it next to another building. The rotation stays the same. **Move by an exact distance** also works.
- [ ] **D10** A walking path accepts tight curves (points a few metres apart).
- [ ] **D11** Map cleanup: Apply asks first, an Undo appears for 15 s, and the Versions list shows "Before map cleanup".

## 3. Present and sharing (10 min, two browsers)

- [ ] **R1** **Versions** sits next to Share. Save a version, change something, then Restore. The project goes back to the saved state, and an automatic "Before restoring…" version appears.
- [ ] **R1** In a second browser (another account with edit access) change a building. Within about 50 s the first browser shows "This project has newer saved changes" with **Reload project**.
- [ ] **R1** **Save as copy** opens a new project that only you own.
- [ ] **R1** After opening the project today, Versions lists a "Daily backup · today's date".
- [ ] **R2** Open the Planning report. Note whether it generates (if it fails, copy the console error and the failing request; first check that migration 029 ran). Overview shows FAR, units/ha and open space %.
- [ ] **P4** The 2D plan legend shows each category once with a count.
- [ ] **X1** Error toasts stay until dismissed.
- [ ] **X2** No GPU tip on a fast machine (expected). On a laptop with built-in graphics, the tip may appear after ~10 s.

## Known, not bugs

- 3 tests fail exactly as on the original branches (MASTER-CHANGES M2b).
- Planning report "non-functional" is still open (Codex R2 step 1).
- Policy maps still load detail tiles one by one (Codex S9 fixes 2–4).
