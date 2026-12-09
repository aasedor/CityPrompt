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
