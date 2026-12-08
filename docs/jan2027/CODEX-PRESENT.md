# CODEX PACKAGE — PRESENT menu + Report, Share, Help (January 2027 classroom release)

Prepared 2026-12-08 against `deployment-version` @ `1f59c31f`, after checking every open branch.
Owner: Andrew Sedor. Target: deployment-ready before the Urban Studies 451 term starts (~8 Jan 2027).
Code freeze: **Thu 2026-12-31**. Lux Modus needs the last week.

---

## 0. Setup and rules (read first)

1. Read `AGENTS.md` and `CLAUDE.md`. Work on top of `origin/claude/jan2027-release` (see `MERGE-ORDER.md`):
   `git switch -c codex/jan2027-present origin/claude/jan2027-release`.
2. Protected files: `promptAssembler.ts`, `archetypeShadeMap.ts`, `clipRenderToZones()`. Don't edit them. If a fix seems to need them,
   stop and report.
3. **Paid renders/videos:** ask Andrew first, state the count, stay within his budget. The free direct-capture preview and the free video
   preview are not verified AI results.
4. One item per commit or small group. Narrow Vitest/pytest, `npm run type-check`, `npm run check-budget`. Don't push.
5. **Priority order for the four weeks** (Andrew: Share is one of the most important features for a group project):
   **R1 Share + versions → R2 Planning report (+ PDF button) → X1 error messages → P1 Image capture → P3/P4 panels and legend →
   P2 references → X2 GPU tip → V1 Video → X3 Lux release process → H1 Help (last).** P5 needs Andrew's decision.

---

## P1. Image: the rendered image must be exactly the view on screen

Andrew: the angle and depth the student picks must be what's captured, and the render must cover that view. He believes a branch fixed
this. **CHECKED 2026-12-08: no open branch contains a capture/framing fix.** The only related commits are already on
`deployment-version` (e.g. `5336876af` "keep initial project framing clear of late context", `de68d6f45` "restore working camera
lenses", `91be6eaeb` "Fix people-only street framing"). If Andrew has a local fix on his desktop, ask him to push it, then
review it against this item.

Likely causes to test (reproduce first; record which one it was):
- **The panel covers part of the canvas.** The Render this view panel overlays the 3D canvas, but `captureDirect3D`
  (`components/viewer/globe/GlobeSitePlannerMap.tsx` ~L3060) captures the whole canvas. The render then includes areas the student couldn't see.
- **The camera moves at capture.** `frameLandscapeContext(...)` re-frames the camera when `landscapeBoundary` is passed. Check that no
  image-render path passes it, and that nothing else (focus plan, initial framing, tile settling) moves the camera between clicking Image
  and the capture.
- **Provider aspect snapping.** GPT Image 2 keeps the capture aspect (`_normalized_dimensions`, `backend/app/services/direct_3d_render.py`
  ~L502). Gemini/Nano Banana snaps to a supported `aspect_ratio` and then crops (`backend/app/services/nano_banana_image.py`
  ~L149, ~L210–219). Check FLUX too. Any crop or extension changes the view.
- **Device pixel ratio / max long edge** downscaling that also changes the crop.

Fix:
1. What's captured = the **visible** viewport. Either capture only the unobstructed canvas rectangle, or dock the panel so the canvas
   resizes (and the camera aspect updates) *before* capture. Choose whichever needs fewer special cases.
2. Freeze the camera from the click until capture completes. Image renders never re-frame.
3. Providers: **pad** the capture to the provider's nearest supported ratio with neutral bars, then crop the output back to the exact
   capture rectangle. The model never invents or loses edge content.
4. Show a thin frame overlay of the exact capture area while the Image options are open ("This is what will be rendered").

**Done when:** at 3 viewport sizes (1366×768, 1440×900, a phone) and 3 cameras (aerial, oblique, street level), the free capture
preview matches the on-screen view: edge features line up within 1% of width. Then **2 paid renders per provider** (after Andrew's OK)
line up the same way. Add a test for the pad/crop maths per provider ratio.

---

## P2. Image: reference images and archetype wiring

Andrew: some archetypes could be wired differently, e.g. some have no reference images.

- **Buildings:** covered by Design **D3e** (render-reference audit, 23 incomplete building archetypes, CI check). Don't duplicate. Make sure
  D3e's audit runs before P1's paid validation renders.
- **Parks and streets are wired differently:** `collectDirect3DArchetypeReferences`
  (`components/viewer/globe/direct3dArchetypeReferences.ts`) sends reference images **only for buildings**. For parks and streets the
  captured 3D materials are the only guide, though their reference sets are complete (130 open-space, 115 street archetypes).
  Experiment: send the reference for the largest visible park and street within the existing limit (8 total; 7 for Gemini), buildings
  first. Compare 3 scenes with and without, **free capture first**, then at most 6 paid renders after Andrew's OK.
  Ship it only if results are better. Write the comparison up in `docs/RENDER_REFERENCE_WIRING_2026-12.md`.
- "Scene" presentation mode sends no references by design (`sourceGeometryOnly`). Leave it.

**Done when:** the write-up exists with side-by-side images, and the change is either shipped behind a setting or rejected with reasons.

---

## P3. Image: tidy the Render this view panel to match the Street View panel

Andrew: make it look like the Street View menu (some buttons differ) and minimize scrolling.

Files: `components/viewer/globe/GlobeAIRenderPanel.tsx` (2,076 lines), `components/viewer/StreetViewPanel.tsx` (999 lines, the target look),
`components/viewer/globe/ImagePresentationControls.tsx`, and the Present step panel in `features/projects/StudentWorkflow.tsx`.

Do:
1. Extract shared building blocks from StreetViewPanel (header, style chips, people/vehicle toggles, prompt box, primary button,
   result card) and use them in both panels. Same spacing, type, button styles and order.
2. Default state, top to bottom: style · Add people / Add vehicles · custom direction (one line, expands) · **Render** (sticky at the bottom
   of the panel) · latest result. Move model choice, source checks, diagnostics and "Compare with the original 3D view" into one
   collapsed **More options**.
3. Keep every existing feature reachable. Don't remove anything. Keep the cost notice visible before any paid action.

**Done when:** in the default state there's **no scrolling at 1440×900 and 1366×768** with one result shown; both panels share components
(diff shows the reuse); existing panel tests updated; screenshots before/after in the PR.

---

## V1. Video: fix controls, and make the keep/drop decision easy

Current state (checked):
- The backend switch `CLASSROOM_RELEASE` already turns paid video off (`backend/app/api/v1/render_attempts.py`: `video_enabled = not
  settings.classroom_release`). Students then see **"Video preview · free"** in Present (`StudentWorkflow.tsx`).
- No open branch has unmerged video work. The October video work (Omni photographic video, route guides, people animation, "Move Walk
  below Video") is already on `deployment-version`.
- Route controls (`components/viewer/VideoRouteEditor.tsx`) are flat screen-space points: click to add; select a point, then click
  again to move it (no dragging); max 24 points; no speed, height or look-direction control.

**Andrew's decision needed** (put it at the top of the approvals doc): for January, (a) **paid video off** (`CLASSROOM_RELEASE=true`),
free preview and Walk only, or (b) paid video on with a per-student cap. Recommended default: **(a)**. Andrew says images are
currently much better than video, and the switch already exists.

Fix controls (needed either way, since the free preview uses the same route):
1. **CHECK with Andrew** which controls fail. Until then, fix these:
2. Drag to move points (pointer events, touch-friendly). Keep click-select-click as the keyboard fallback.
3. Show the route in 3D on the ground plane, not only as a screen overlay, so it still makes sense after the camera moves.
4. Per-route speed (slow walk / walk / cycle) and camera height (eye level / raised). Defaults stay as today.
5. Preview scrubbing: play / pause / scrub in `LocalVideoPreview.tsx`.

**Done when:** a student can draw, drag-edit, preview and redo a route on mouse and touch with no dead clicks; the switch is set the way
Andrew chose on both his host and Lux's (see Lux section); tests cover point dragging and the speed/height presets.

---

## R1. Share and versions (top priority)

What exists (checked):
- `backend/app/api/v1/shares.py` + `components/sharing/ShareModal.tsx`: the **owner** creates an invitation for an email with **viewer
  or editor** permission. The owner copies the invitation link and sends it (no email is sent by the app). The teammate signs in with
  that address and accepts. There's also a public **presentation link** (view only). Only the owner can manage sharing.
- Edit safety: per-zone optimistic concurrency (`updated_at` check → HTTP 409 in `site_zones.py`), per-zone history and revert
  (`/projects/{id}/history`, `/history/{id}/revert`), and undo/redo snapshots.
- **No live sync.** The collaboration websocket is deliberately closed (`backend/app/api/v1/collaboration.py`), and the project
  page refetches every 10 minutes. Teammates don't see each other's edits until reload.
- **No project-level versions, "save as" or duplicate.**

Build:
1. **End-to-end share test** (Playwright): owner invites two editors and one viewer → each accepts via link → editors edit, viewer can't →
   owner revokes one → access is gone. Fix anything that fails. Andrew hasn't tried this flow yet.
2. **Teammate changes banner:** poll a cheap project revision (e.g. max `updated_at` across zones/buildings/details) every 20–30 s
   while the page is visible. If someone else changed the project, show "A teammate changed this project. Reload to see the latest" with a
   Reload button. Keep unsaved local drafts on reload (existing draft system). Turn existing 409s into a plain message with the same Reload action.
3. **Named versions.** "Save version" (name + optional note), available to editors. Stores a full project snapshot: zones, buildings,
   details, land-use studies, street designs, render references. Images/videos are referenced, not copied.
   - **Version list** with who/when, and **Restore**. Restore first saves the current state as an automatic version
     ("Before restore by X"), so a restore can itself be undone.
   - **Automatic versions:** once a day on first edit, and before any bulk delete.
   - Only the owner can delete versions.
   - Restore has to cope with derived state: invalidate and rebuild Community 3D / residual landscape the same way undo does
     (`_invalidate_residual_landscape`, `lock_residual_landscape_project`). Model Library references are restored by id. Nothing is re-uploaded.
4. **Save as copy** (duplicate project): a new project owned by the person copying, with the same snapshot and no shares. For
   "let me try something without touching the group's version".
5. UI: a **Versions** entry next to Share in the studio controls (`StudioControls`, `onTeam`). Keep the existing per-object History.

Migrations: new tables (e.g. `project_versions`) with Alembic migrations. Write the migration so it's safe on Lux's database too. No
destructive changes.

**Done when:** the Playwright share test passes; two browsers editing the same project see the teammate banner within 30 s; a version can
be saved, a destructive change made, and the version restored exactly (zones, buildings, details, land-use study, street designs) and
the restore itself undone; save-as-copy produces an independent project; backend tests cover permissions (viewer can't save or restore;
editor can; owner-only delete).

---

## R2. Planning report: make it work, then make it useful

Andrew: the report is **non-functional right now**. Intended content: an overview of the development (number of buildings, land-use
zones, **property value uplift**), plus a **bylaw scan that flags** possible non-compliance (parking requirements, setbacks, alignment
with the LAP). **It never blocks building. It only flags.**

What exists: `features/studentReports/StudentPlanningReport.tsx` (opened from the studio controls, `ProjectViewPage.tsx` ~L1419),
`backend/app/api/v1/student_reports.py`, `backend/app/services/student_report.py` (1,316 lines, deterministic, no AI calls). Policy text
comes from stored `PolicyDocument`/`PolicyChunk` rows and needs an `UrbanDnaSnapshot` for the boundary. On a fresh host those tables
may be empty.

Step 1. **Reproduce and fix "non-functional"** on a production build with a realistic class project. Record the failing request,
status and console error in the commit message. Check whether policy documents and Urban DNA are seeded on Andrew's host and on Lux's.
If seeding is the problem, write a seed command and document it.

Step 2. **Content** (one report, three sections, every number with its source):
- **Overview:** site area; number of buildings; dwelling units (where known); gross floor area; storeys/height range; FAR; units/ha; land-use
  zones from the Land Use Map Studio study (Site S8) with area per district; open space %; street length; parking spaces drawn.
- **Property value (indicative):** existing assessed value inside the boundary (already computed by `SiteAssessmentPanel` / site
  assessment, City dataset `4ur7-wsgc`). Proposed value as an **illustrative estimate**: proposal floor area by use × the median assessed
  value per m² for the same property type among nearby assessments (250 m buffer, latest roll year). Show the method, the sample size and
  a clear label: "Illustrative teaching estimate. Not an appraisal or a City assessment." If the sample is too small (fewer than 10
  comparables), say so and show no number.
- **Bylaw and policy scan (flags only):**
  - Use: permitted / discretionary / not listed for the district, from `zoningCatalogue/districtRules.json`. Matching logic exists in
    `zoningCatalogue/matching.ts`.
  - Height vs district height, using `districtRules.json` `height` with its note (contextual/mapped).
  - Setbacks, parcel coverage, FAR: from Site package **S7 built-form data**, for the 17 scoped districts. Others say "not checked; see bylaw".
  - Parking: **CHECK** what Bylaw 1P2007 currently requires for the scoped districts and uses (Calgary has amended its parking rules in
    recent years). Flag only rules you can cite with a section. Otherwise report "not checked" with the bylaw link.
  - LAP alignment: the site's LAP Urban Form category from `policyPlans/data/*UrbanForm.json`, with the plan's own considerations text.
    Building Scale maps aren't bundled, so say "Building scale not checked" and don't infer a height. Reuse the existing
    `ceiling_reconciliation` logic where it applies.
  - Each flag: plain-language sentence, severity (info / check / likely issue), the rule and section, and a link. No pass/fail
    language, nothing that blocks.
- Keep the existing export (`/{report_id}/export`, HTML) and make it print to PDF cleanly.

**Done when:** the report opens and generates on Andrew's host and on a fresh Lux-style database (after the documented seed); a test
project with known values produces the expected counts, the indicative value with method shown, and at least one flag in each category;
backend tests cover each flag rule and the "too few comparables" case.

Dependencies: Site S7 (built-form data) and S8 (land-use study) feed this. If they slip, the report shows "not checked" for those rows.

---

## H1. Help: update at the very end

Do this **last**, after Site, Design and Present are merged into `claude/jan2027-release`.
- Rewrite the onboarding tour (`components/viewer/OnboardingTour.tsx`, `STEPS` and `PLACEMENT_STEPS`) to follow the final workflow:
  **Site** (boundary → context → land use → policy) → **Design** (buildings/parks/streets by the new categories → details → ground
  surface → import/export) → **Present** (frame the view → Image → Video/Walk) → **Report** → **Share & Versions**.
- Every step's `target` must exist in the final UI. Today step 8 targets `[data-tour="ai-render-btn"]`, which Design D7 removes.
  Add a test that renders the project page and asserts every tour target is present.
- Short "Workflow" card in Help with the same steps, plus links to the bylaw, LAP and data source pages already used in the app.

**Done when:** the tour runs start to finish on the final build with no missing targets, on desktop and phone widths.

---

## Additions from feedback (8 Dec)

- **P1 evidence:** a Lux tester screenshot shows the Render this view panel covering about half of the 3D view while the render shows a
  different area. That supports cause 1 in P1.
- **P3:** also streamline the **Street View render pop-up**, which a tester found has too many steps and selections (L-B6). Same shared
  components, fewer clicks to the first render.
- **V1:** add plain instructions in the video panel: "Map your own route: click points on the map in order; drag a point to move it;
  press Done; then Preview" (F5). Show them the first time and keep them behind a "?" afterwards.
- **R1:** label the public link "View-only presentation link". A tester opened it in a private window to find out why he couldn't edit (F16).
  Next to it: "To edit together, invite teammates above."
- **R2:** the tester got "The report could not be saved or loaded. Your design is still available." (F10). Start step 1 with that
  message. **The top-bar PDF button does nothing** (F11). Find what it should produce (project PDF) and make it work, or hide it until it does.

## P4. Plan map legend and labels

Student feedback F9 (screenshot): in the plan map the legend adds random-looking, similar colours that are hard to tell apart; entries
repeat (many "Streets and Paths"), and the automatic labels can't be edited. Zone colours come from `ZONE_TYPE_CONFIG`
(`frontend/src/types/index.ts`) and object styling.
- One legend entry per category, no duplicates; colours from a palette chosen for distinctness, with patterns for categories that
  must share a hue.
- Labels: let students rename an object's map label (stored on the zone), hide individual labels, or turn labels off.
- Toggle legend categories on and off.
**Done when:** the tester's project shows a short, readable legend; a renamed label persists; tests cover deduplication.

## P5. Render credits (Andrew decides)

C2: the tester used his weekly limit in about 7 renders. In the image panel, make **"Export current 3D view · free"** the obvious
first option and explain it can be taken to other tools. Andrew decides the class credit policy (per student or per group, weekly amount)
before 31 Dec. Record the decision in the approvals doc and on both hosts' configuration.

## X1. Error messages last long enough to read

F17 (screenshot of a placement error): errors vanish before students can read them. Error toasts stay until dismissed, or at least 10 s
(`<Toaster>` in `frontend/src/main.tsx` and `toast.error` calls). Info toasts can stay short. Repeated identical errors replace the
current toast instead of stacking.

## X2. Integrated GPU: detect and advise

F1: on a laptop's integrated GPU the app was "basically unusable"; switched to the discrete GPU it ran on high detail without a glitch.
- Read the renderer name (`WEBGL_debug_renderer_info` when available) and measure frame rate for a few seconds after load.
- If it's an integrated GPU or frame rate stays low, show a one-time tip: how to make the browser use the high-performance GPU (Windows
  Graphics settings / browser setting), and a button to switch to a lower 3D detail setting.
- Put the same tip in Help (H1).

## X3. Lux Modus release process

Lux tracker L-E2 asks how GitHub updates should be managed. Write `docs/jan2027/LUX-RELEASE-PROCESS.md` with Andrew and confirm it with
Lux's developers:
- The source of truth is `aasedor/CityPrompt`, branch `deployment-version`. Releases are tagged (e.g. `release-2027-01`).
- Each release ships with a handoff note like `LUXMODUS_HANDOFF.md`: what changed, LFS objects to sync, database migrations (R1),
  seed commands (Model Library, policy documents/Urban DNA), configuration (`CLASSROOM_RELEASE`, render credits), and server settings
  (gzip, cache headers, `.wasm` MIME).
- How Lux pulls it (their repo `beemanbesh/2D-Maps2`): merge the tag, never cherry-pick; resolve the **LFS budget** problem on their side first.
- Who tests what before students see it, and how bugs come back (their tracker → this file's master list).

## Lux Modus impact

- **R1 needs a database migration** (new versions table). Run the Alembic migration on Lux's database too. The share flow's links use
  `window.location.origin`, so links created on their host point to their host. Check that's what they want.
- **R2** may need policy-document / Urban DNA seeding on their database. Include the seed command in the handoff.
- **V1:** set `CLASSROOM_RELEASE` (and the video decision) on their backend config too.
- **P1** changes how renders are cropped and padded (backend). If their platform calls CityPrompt's render API directly, tell them.
- P2, P3, H1 are frontend-only.

## Final check before handing back

- [ ] R1, R2, X1, P1, P3, P4, P2, X2, V1, X3, H1 committed in priority order; nothing pushed except your own `codex/jan2027-*` branch
- [ ] Andrew's decisions recorded in the approvals doc: video on/off, P2 ship/reject, any paid renders used (count)
- [ ] Playwright share test and tour-target test in CI
- [ ] Migrations reviewed; seed commands for Lux written
