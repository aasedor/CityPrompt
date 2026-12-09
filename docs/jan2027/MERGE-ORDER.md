# MERGE ORDER — January 2027 classroom release

Prepared 2026-12-08 against `deployment-version` @ `1f59c31f`.
Use with `CODEX-SITE.md`, `CODEX-DESIGN.md` and `CODEX-PRESENT.md`. The Present package brings in no extra branches: no open branch has
unmerged capture-framing or video work.

## Branches

| Branch | Commits ahead / behind `deployment-version` | Used by |
|---|---|---|
| `catalogue-reconciliation-local-trial` | 6 / 0 | Design D1 (parks, picker images) |
| `proposed-Lux-local-trial` | 33 / 0 | Design D1 (streets), D4 (import) |
| `claude/tender-albattani-fsnp50` | 102 / 0 | Design D1 (buildings, parks, streets, details) |
| `claude/building-resize-pilot` | 15 / 32 | **Not in scope** unless Andrew adds it |
| `codex/site-menu-jan2027` | new | Site package |

## Status (8 Dec 2026)

Steps 1–4 are **done** on `claude/jan2027-release` (pushed). Claude's checks there: `npm run type-check` passes. Vitest on
the merge-affected areas (street sections, junctions, rail/Stephen Ave streets, cross-section builder, import dialog, parks,
zoning catalogue): 431 passed, **15 failed, all with "Hydrate the exact … GLB with git lfs fetch"**. These need real LFS files, which
the cloud checkout doesn't have. `vite build` also stops at "Recovered details are not hydrated" for the same reason. **Step 5 must run on
a hydrated desktop checkout.** Also regenerate `runtimeAssetManifest.json` there (`npm run generate:runtime-assets`). It was
three-way merged by URL, not generated.

Branch names from here: Codex works on `codex/jan2027-site`, `codex/jan2027-design` and `codex/jan2027-present`, all from
`origin/claude/jan2027-release`, and merges them back into it in the order below. Then one PR `claude/jan2027-release` → `deployment-version`.

## Order

1. ~~`git switch -c release/jan2027 origin/deployment-version`~~ Done as `claude/jan2027-release`.
2. ~~Merge `catalogue-reconciliation-local-trial`.~~ Done (`5026597e`).
3. ~~Merge `proposed-Lux-local-trial`.~~ Done (`a5574836`).
4. ~~Merge `claude/tender-albattani-fsnp50`.~~ Done (`0c6e701c`). The three conflicts were resolved as follows; review them:
   - `streetSectionProfiles.ts` (vs Lux): kept Lux's right-of-travel sort and its `tracks`/shared-lane rules, and applied tender's
     explicit per-band `zoneType` first. All four new street pilots carry the `x` offset the sort needs. Street-section, junction and
     rail/Stephen Ave tests pass.
   - `catalogueHeroImages.json`: union of both sides (16 + 17 new keys, no duplicates, 244 total).
   - `runtimeAssetManifest.json`: three-way merged by URL against the common base. **Regenerate it on a hydrated checkout** and run
     `npm run check:runtime-assets`, `npm run test:catalogue-delivery` and `python -m tools.catalogue_promotion check`.
   - Tender also changes the protected `frontend/src/data/archetypeShadeMap.ts`. Take it as committed and flag it in the PR.
5. Run the full checks: `npm run type-check`, `npx vitest run`, `npm run check-budget`, backend pytest for touched services.
   Fix only merge breakage here. Feature work happens in the packages.
6. Design package work on `codex/jan2027-design`.
7. Site package work on `codex/jan2027-site`. Lux's changes to `ProjectViewPage.tsx` are already merged, so line numbers in the packages
   may have shifted by a few lines.
8. Present package on `codex/jan2027-present`, in its priority order (see CODEX-PRESENT.md §0).
   **H1 Help goes last**, after everything else is merged, because the tour must match the final UI.
   Andrew's sign-offs for all three packages go in one file: `docs/jan2027/APPROVALS.md`.
9. Codex merges each package into `codex/jan2027-release` (created from `claude/jan2027-release`; see `CODEX-MASTER-PROMPT.md`).
   Andrew reviews, then opens one PR `codex/jan2027-release` → `deployment-version`. **Freeze: 2026-12-31.**
10. After merge: write the Lux Modus handoff (what changed, LFS objects, Model Library seed commands, the R1 database migration,
    R2 policy/Urban DNA seed, `CLASSROOM_RELEASE` setting, server config for gzip/cache/wasm)
    the same way `LUXMODUS_HANDOFF.md` was written.

## Leftover branches: probably safe to delete (Andrew decides)

Checked 2026-12-08: `deployment-version` already has the same content, plus later additions, for each of these. The only remaining
differences are things the newer branch removed or added afterwards.
- `codex/five-building-catalogue-readiness-20261119`: published as PR #52 ("Publish five reviewed fixed-native buildings").
- `codex/claude-details-live-20261117`: all 487 files already on `deployment-version`.
- `codex/street-view-live-20261120`: Street View opt-in context landed in `7e89e6814` / `75966a015`. **CHECK** that `ed1efef92`
  ("Restore opt-in Street View context for street renders") adds nothing beyond those before deleting.
Do not delete branches yourself. List them for Andrew.
