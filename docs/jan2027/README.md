# January 2027 classroom release: start here (for Codex)

## What we're trying to achieve

CityPrompt goes in front of Andrew Sedor's Urban Studies 451 class ("Planning in the Canadian City", University of Calgary) when the
term starts around **8 January 2027**. Students work **in groups** on a final project: choose a real Calgary site, understand its
context and policy, design a community (buildings, parks, streets) and present it with images, a planning report and a shared project.

The same release goes to **Lux Modus**, a LiDAR company that hosts CityPrompt and integrates it into their platform
(`app.luxmodus.com/city`). Their testers and a former student tried the app in November–December. Their findings are in this release.

What "done" means for students, in priority order:
1. **Groups can work safely together:** share, see teammates' changes, save versions, and recover from mistakes (R1, D11).
2. **The site menu teaches the place:** context, land use with real bylaw rules, policy maps that load fast (Site package).
3. **Design is credible and consistent:** bylaw/TAC language, ready catalogue items, bridges and intersections that connect, imports
   and exports for other tools (Design package).
4. **Presenting is faithful:** the render shows exactly the chosen view, the report works and flags issues, and costs are clear (Present package).
5. Nothing blocks a student. Policy and bylaw checks **flag**. They never prevent building.

Keep `docs/CLASSROOM_READINESS_PLAN_2026-09-20.md` in mind: independent authoring, plausible geometry, reliable recovery, faithful visuals.

## Where things are

| File | What it is |
|---|---|
| `MASTER-CHANGES.md` | **The master list.** Every change requested by Andrew, the student and Lux, with source, package item, owner and status. Update the status as you go. |
| `MERGE-ORDER.md` | Branch plan, what's already merged, and the order to work in |
| `CODEX-SITE.md` | Site menu work (S1–S12) |
| `CODEX-DESIGN.md` | Design menu work (D1–D12) |
| `CODEX-PRESENT.md` | Present, report, share, help, and cross-cutting items (P1–P5, V1, R1, R2, H1, X1–X3) |
| `APPROVALS.md` | Decisions and sign-offs only Andrew can give. Prepare evidence there; never fill in his approval. |
| `TEST-PLAN.md` | Build a test community and check every change (Phase 1 and Phase 3) |
| `PROGRESS.md` | Session log. Read it first, append to it last, so work can resume |

## Branches

- `claude/jan2027-release`: **the integration branch.** Based on `deployment-version` @ `1f59c31f`, with `catalogue-reconciliation-local-trial`,
  `proposed-Lux-local-trial` and `claude/tender-albattani-fsnp50` merged and their conflicts resolved (see MERGE-ORDER).
- Work on `codex/jan2027-site`, `codex/jan2027-design` and `codex/jan2027-present`, each from `origin/claude/jan2027-release`. Merge them back
  into it when each package's checks pass.
- Never push to `deployment-version` or `main`. Andrew opens the final PR `claude/jan2027-release` → `deployment-version`.
- Claude (cloud) may also push `claude/jan2027-*` branches for items Andrew assigns to it. **Before starting an item, check
  `MASTER-CHANGES.md` and `git branch -r | grep jan2027` so two agents don't do the same work.**

## First steps on Andrew's desktop

**Codex: start with `CODEX-MASTER-PROMPT.md`.** It is the full prompt for all three phases.

**Andrew, tonight:** `TONIGHT-CHECKLIST.md` is a 45-minute check of everything Claude built. `LUX-RELEASE-NOTE-DRAFT.md` is a draft of the note to Lux.

1. `git fetch origin && git switch -c codex/jan2027-design origin/claude/jan2027-release` (or `-site` / `-present`).
2. Hydrate assets (`git lfs fetch` / `git lfs checkout` and the repo's materialize step). The cloud checkout had only LFS pointers.
3. Run MERGE-ORDER **step 5**: regenerate `runtimeAssetManifest.json`, `npm run type-check`, `npx vitest run`, `vite build`,
   `npm run check-budget`, `python -m tools.catalogue_promotion check`, and touched backend pytest. Fix merge breakage only, then commit.
4. Work through the packages in the priority order in MERGE-ORDER. Commit one item at a time. Update `MASTER-CHANGES.md` status in the same commit.
   **Before starting any item, read its row in `MASTER-CHANGES.md`.** Items marked done or part done by Claude are already on this branch:
   browser-check them and finish only the remainder named in the row. Don't rebuild them.

## Rules that apply everywhere

- Read `AGENTS.md` and `CLAUDE.md` first. Protected files: `promptAssembler.ts`, `archetypeShadeMap.ts`, `clipRenderToZones()`. Tender's
  existing change to `archetypeShadeMap.ts` is merged as committed and must be flagged in the final PR.
- **No paid renders or videos without Andrew's OK** (count and budget). Free capture previews are not AI results.
- **Every "CHECK" in a package is a real verification** against the live source (City data, bylaw, Google policy). Record what you found.
  If it fails, stop that item and report. Don't substitute data or invent numbers (setbacks, slopes, parking).
- Design project downloads (CAD, GIS, vector plans and GLB) contain the authored proposal. Present captures the live editor view with the city and terrain.
- Freeze **31 Dec 2026**. If an item can't be finished, use its documented fallback (usually: hide behind a flag) and record that in `MASTER-CHANGES.md`.
- Lux Modus needs a handoff at the end (X3): LFS objects, database migrations, seed commands, configuration, server settings.
