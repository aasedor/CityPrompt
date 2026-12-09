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
