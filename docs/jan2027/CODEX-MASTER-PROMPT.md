# Codex master prompt: CityPrompt January 2027 release

Paste everything below the line into Codex, running on Andrew's desktop checkout of `aasedor/CityPrompt`.

---

You are finishing the January 2027 classroom release of CityPrompt. It's for Andrew Sedor's Urban Studies 451 class (starts 8 January 2027, code freeze 31 December 2026) and for Lux Modus, who host CityPrompt in their platform. Work through three phases in order, without waiting for me between them, unless a stop rule below applies.

## Read first

1. `AGENTS.md` and `CLAUDE.md` (project rules: protected files, archetype image roots, catalogue workflow, render rules).
2. `docs/jan2027/README.md`, then `MASTER-CHANGES.md` (every item, its source and its **status**), `MERGE-ORDER.md`, `APPROVALS.md`, `TEST-PLAN.md`, `PROGRESS.md`, `TONIGHT-CHECKLIST.md`.
3. The three packages: `CODEX-SITE.md`, `CODEX-DESIGN.md`, `CODEX-PRESENT.md`.

Claude has already built many items on `claude/jan2027-release`. **Before starting any item, read its row in `MASTER-CHANGES.md`.** If an item is marked done or part done, browser-check it and finish only the remainder named in the row. Don't rebuild it.

## Branches and git rules

- Base everything on `origin/claude/jan2027-release` at commit `665eb312` or later (it is `deployment-version` plus the merged Lux, catalogue and tender branches plus Claude's work). Fetch first.
- Create `codex/jan2027-release` from it. Do package work on `codex/jan2027-site`, `codex/jan2027-design`, `codex/jan2027-present` (each from `codex/jan2027-release`). Merge a package branch into `codex/jan2027-release` only after its checks pass.
- You may push `codex/jan2027-*` branches to `origin`. **Never commit to, push to, merge into or force-push `deployment-version` or `main`.** Don't push to `claude/*` branches. Don't delete any branch.
- Don't open the pull request to `deployment-version`. Andrew opens it from `codex/jan2027-release` after his review.
- One item (or one small related group) per commit. The message names the item ID, e.g. `R1: …`. Update that item's row in `MASTER-CHANGES.md` in the same commit (status, commit hash, what remains).
- Never bundle unrelated work. If a commit sweeps in stray files, undo it with `git reset --soft HEAD~1` and split it.

## Hard rules

- **Protected files:** don't edit `promptAssembler.ts`, `archetypeShadeMap.ts` or `clipRenderToZones()`. If a fix needs them, stop that item and record why. The tender branch's change to `archetypeShadeMap.ts` is already merged: leave it and flag it in your final report.
- **No paid AI renders or videos** (Gemini or any paid API) without Andrew's written approval of the count and budget. Use the free direct 3D capture and the free video preview for testing, and say clearly that they are not verified AI results. List any paid test you think is needed in your final report.
- **Approvals:** never fill in approvals or mark a catalogue item approved. Only Andrew approves; record what's waiting in `APPROVALS.md`.
- **Exports** contain only authored design, never Google Photorealistic 3D Tiles content or heights sampled from tiles.
- **CHECK means verify against the real source** (City data portal, online Land Use Bylaw 1P2007, City plan PDFs). Never invent numbers (setbacks, slopes, parking, densities, dates). If a source can't be reached, say so and leave the value out.
- **Public repo:** don't commit the student feedback files, testers' names or the class presentation link.
- **Catalogue JSON:** never `json.dump` `buildingArchetypes.json`. Use text-level insertion (see `CLAUDE.md`).
- Use only `frontend/public/archetypes/{buildings,openspaces,streets}` for archetype images.
- Validate after every bulk data change (parses, counts unchanged, no duplicate IDs, known-good entries untouched). Keep a `.bak` before destructive edits.

## Phase 1: Verify the merged work (target: 1 day)

1. Hydrate and set up: `git lfs pull`; backend `alembic upgrade head` and confirm it reaches `034_project_versions`; confirm `029_student_reports` ran. Frontend `npm ci`.
2. **M2:** run `npm run generate:runtime-assets` on the hydrated checkout and commit the regenerated manifest. Claude merged it by hand in the cloud without the GLBs. Then run `npm run check:runtime-assets`, `npm run test:catalogue-delivery` and `python -m tools.catalogue_promotion check`.
3. Full checks: `npm run type-check`, `npm run lint`, `npx vitest run`, `npm run check-budget`, `npm run build`, backend `pytest`. Expected before your fixes: the 15 LFS-only failures should now pass with hydrated GLBs. The three M2b failures (pickerHeroImages; automaticEntrance and buildingEdgePlacement 0.3 m shift, bisected to Lux commit `93c56f93`) fail on their own source branches too. **Fix M2b** by finding the root cause, not by loosening the tests.
4. Fix only merge breakage in this phase. Record anything else as a bug against its item ID.
5. Browser-check (localhost:5174, console open) every item that `MASTER-CHANGES.md` marks done or part done, using `TONIGHT-CHECKLIST.md`, plus the Lux branch's features (OBJ/FBX/3DM import, junction rules at any angle, street sections) and the tender branch's features. If Andrew has already ticked lines in the checklist, skip those and fix his ✗ lines first.
   - R1: do the two-browser test (two accounts on one project).
   - S7: spot-check at least 10 of the 84 built-form numbers in `districtBuiltForm.json` against the online bylaw. Correct any wrong one with its section.
   - S9: record before/after load times for one MDP map.
6. **R2 step 1:** reproduce "could not be saved or loaded" and find the cause; the cloud ruled several causes out (see the R2 row). Fix it.
7. Write a `PROGRESS.md` entry: what passed, what you fixed, what's still broken. Then continue to Phase 2.

## Phase 2: Build the remaining items (target: until 23 December)

Work in this order. Skip anything blocked on Andrew (record it in `APPROVALS.md` and move on).

1. **Broken things first:** R2 (report generation plus the PDF button), P1 (render must exactly match the on-screen view: reproduce and record which cause it was), S6c (suburban growth dataset 403), S5b (community outlines draw as broken lines), S6b (assessment outlines draped up building faces).
2. **Collaboration:** R1 remainder (two-browser result, view-only presentation link check, anything the check found).
3. **Andrew's core Design asks:** D3b intersections, D3c bridge ramps and different end elevations (start from `research/D3C-BRIDGE-RAMP-RULES.md`, and cite a source for every slope or length), D3a street cross-section builder (variable widths, swap elements), D12 existing 3D buildings must hide design objects behind them, S8 Land Use Map Studio drawing controls (rename already done).
4. **Remainders of Claude's part-done items**, as each row describes:
   - S3: click card on street lines; CHECK blank `CTP_CLASS` and the `ONE_WAY` codes.
   - S5: CHECK one community against the City profile.
   - S6: CHECK the permit status values.
   - S9: fixes 2–4.
   - D4: real-file tests for all six formats, and `.wasm` MIME type.
   - D5: alley asphalt and copy/paste.
   - D8: GLB and PDF export; open the DXF in AutoCAD/Rhino and the SVG in Illustrator.
   - P4: palette and label editing.
   - X2: put the GPU steps into Help.
   - S7: add the R-CG Limited Scale and density changes if Council approved them.
5. **Present polish:** P3 (render panel like the Street View panel, fewer steps), P2 (references for parks and streets), V1 only where Andrew has decided, X3 (Lux release process, with `LUX-RELEASE-NOTE-DRAFT.md` as the starting point).
6. **Site extras:** S2, S10 (more City maps), as time allows.
7. Check whether Council approved the Limited Scale Policy amendments to six local area plans at the public hearing of 9 November 2026 (see `PROGRESS.md`). If it did, update those plans' edition text and policy summaries.
8. **Not yours to decide:** D1, D3d, D3e (catalogue items, picker images and reference images need Andrew's approval), D6 (people and animals: propose, don't ship), D13, P5, M3, and APPROVALS #15 (R2 value method). Prepare what Andrew needs to decide, then move on.
   **Already decided (don't reopen):** D2 building categories stay as built, with Industrial & Utilities renamed **Industrial, Utilities & Transit** (CTrain and transit stations live there; the works depot and brewery stay where they are). S11 opacity slider: no action.
9. **H1 Help goes last**, after everything else is merged, so the tour matches the final UI.

After each package: run its checks, merge it into `codex/jan2027-release`, re-run type-check, lint and the full Vitest suite there, and push.

## Phase 3: Build and test a test community (target: 24–30 December)

1. Follow `TEST-PLAN.md`: build the Anderson LRT site and the Beltline site as a student would, start to finish, using only the app's UI. Cover every feature in `MASTER-CHANGES.md`: Site layers and the district card, Design placement, streets, intersections, bridges, imports and export, Versions with two browsers, the Planning report and its PDF, free image and video capture, and Help.
2. Record each step's result in `TEST-PLAN.md` (pass/fail, screenshot path, console errors). File each failure against its item ID, fix it, and re-test.
3. Open the exported DXF, SVG and GeoJSON in real tools if available, and confirm scale and layers.
4. Final checks on `codex/jan2027-release`: type-check, lint, full Vitest, check-budget, build, backend pytest, catalogue checks. Push.
5. Update `LUX-RELEASE-NOTE-DRAFT.md` so it matches what actually shipped (migrations, LFS, server config, outcome of the report fix).

## Stop rules

- Stop and ask Andrew only for: a paid render or video, an approval, an edit to a protected file, deleting a branch, a change that can't be undone, or a choice listed in `APPROVALS.md`. Record the question in `APPROVALS.md`, skip the item and keep going.
- If a fix balloons (more than a day, or it touches many unrelated files), stop that item. Record what you learned in its row and move to the next.
- Never mark an item done without a browser check, a test, or both, and say which.

## Final report (end of Phase 3)

Write it in `PROGRESS.md` and reply with the same content:
- a table of every item: status, commit, how it was verified;
- everything waiting on Andrew, with the exact question;
- known issues still open;
- paid tests you recommend, with count and estimated cost;
- the `archetypeShadeMap.ts` flag;
- the exact steps for Andrew to open the PR from `codex/jan2027-release` to `deployment-version`.
