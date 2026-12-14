# Classroom release checks

The current preflight uses 'starter-v2.json' and packages it in
'backend/app/data/classroomReleaseStarterV2.json'. Run the commands below
with frontend dependencies installed. The preflight reads the production
picker, verifies its exact renderer methods and revisions, and checks the
native street roster and recipes in both applications. See
[December runtime evidence](../../docs/CLASSROOM_RUNTIME_REVIEW_2026-12-13.md).
The v1 model installer still owns its three original library paths for
saved projects. Do not substitute its installation report for v2 preflight.

## Historical classroom starter v1

`starter-v1.json` owns the finite first-release roster: three buildings, three
streets and three parks. It locks existing model, module, texture and reference
bytes, with separate asset and runtime review status. Inclusion is an integration
target, not visual approval or proof of a hosted classroom release.

Run from the repository root:

```text
python scripts/classroom_release.py sync
python scripts/classroom_release.py check
python scripts/classroom_release.py preflight --public-root <deployed-public-directory> --report artifacts/classroom-preflight.json
python scripts/classroom_release.py preflight --public-root <deployed-public-directory> --require-release
```

`sync` writes the current frozen roster to `backend/app/data/classroomReleaseStarterV2.json`
for the API readiness check. The frontend and backend `classroomStarter.json`
files serve their expanded runtime catalogues and follow the catalogue registration workflow.
`check` validates the frozen roster, its packaged copy and the runtime recipe mirrors.
`preflight` checks the selected runtime revisions and each dependency's byte count and SHA-256.
Text locks normalize line endings. Binary locks require the original bytes.
`--require-release` also reads the actual production picker through the frontend catalogue
audit, checks each placement and revision, and requires the recorded review evidence.
Install the frontend dependencies to run this check. API readiness accepts the resulting
version 2 receipt only when its checked bindings, byte locks and native recipe data agree.

In a sparse checkout, include the manifest's repository dependencies and public
paths (prefixed with `frontend/public/`) before selective `git lfs pull`/checkout.
The native streets require both `frontend/public/street-kits/pilots/` directories;
ordinary catalogue thumbnail checks do not cover their dynamic module URLs.
Do not regenerate models to repair a missing tracked file.

The infill GLB is an exact copy of the previously demonstrated v006 model from
the D5 trial, SHA-256
`eeb0d1d878ec474e6743a1e1aeef7bf84dfda360c1150662b60430095f26ac37`.
Packaging preserves those bytes; it does not perform a new RLASM keeper review,
activate a family, seed a database or upload storage objects. Library seeding and
destination-bucket readback remain separate release requirements. The other two
building models retain their existing architectural-clay library packages.

The roster covers archetype dependencies; it does not replace the full app's
runtime asset manifest, service configuration, Model Library storage check or
Currie browser rehearsal. After changing a dependency, inspect it and deliberately
update its lock; never accept newly generated hashes merely to make a check green.
