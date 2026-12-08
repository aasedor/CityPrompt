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
