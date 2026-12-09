# CityPrompt January release handoff for Lux Modus

Andrew and Lux Modus can use this proposed process to review the same CityPrompt build before Urban Studies 451 begins on 8 January 2027. The classroom code freeze is 31 December 2026.

## Release source and ownership

Andrew reviews `codex/jan2027-release`, opens the pull request to `deployment-version`, and confirms the integration commit. The source of record is `aasedor/CityPrompt` on `deployment-version`. After approval, Andrew can tag the exact release commit, for example `release-2027-01`, and send the tag, full SHA, asset manifest, verification results and known limitations with the [release note](LUX-RELEASE-NOTE-DRAFT.md).

Lux verifies the SHA and merges that tag into a trial branch in `beemanbesh/2D-Maps2`. An example from the Lux checkout, after registering `aasedor/CityPrompt` as the `cityprompt` remote:

```sh
git fetch cityprompt tag release-2027-01
git rev-parse release-2027-01^{commit}
git merge --no-ff release-2027-01
```

Lux owns conflict resolution, testing and promotion on its platform. Resolve its Git LFS storage and bandwidth limit before opening the preview. The earlier [Lux handoff](../../LUXMODUS_HANDOFF.md) recorded an asset-transfer gap. Confirm the new LFS receipts for the tagged commit.

## Prepare the preview

1. Hydrate Git LFS for the release tag. In `frontend`, run `npm ci`, `npm run check:runtime-assets:hydrated` and `npm run test:catalogue-delivery`. Use the [hosted frontend build](../../scripts/build_hosted_frontend.py) to package the verified assets and a `version.json` receipt. Check one downloaded GLB hash and one policy map image on the preview origin.
2. Snapshot the preview database and object storage. In `backend`, run `python -m alembic upgrade head` and `python -m alembic current`. Confirm `034_project_versions` is current and `029_student_reports` exists in the migration history. Both migrations were exercised on the scratch classroom database.
3. With the preview's normal backend configuration, run `python scripts/check_model_library_storage.py --require-catalogue` from the repository root. Resolve missing published bindings using the reviewed asset manifest and Lux's configured object storage and seed owner. The exact RLASM seed script accepts `--dry-run` and `--verify` with `--rlasm-clay-only` and class-approved `--candidate` entries. Keep the release guards for unpublished trials.
4. If the Calgary policy corpus is missing, run `python scripts/seed_policy_corpus.py --city calgary` from `backend`. The command reports seeded and skipped documents. Supply checked source PDFs with `--from-dir` if the host blocks a download. Urban DNA snapshots are built for individual zones by the application. For the reported planning-report error, the verified fix omitted an empty optional evidence snapshot. First test the report on an ordinary saved drawing.
5. Apply the approved classroom configuration in Lux's preview. The published January default leaves paid video off with `CLASSROOM_RELEASE=true`. Classroom startup also requires the Direct 3D job configuration. Keep the class render-credit decision in [APPROVALS.md](APPROVALS.md). Verify that sharing links use the correct origin and that both an editor and viewer see their intended controls.
6. Use the [classroom nginx configuration](../../deployment/classroom/nginx.conf) as a reference. Verify compressed GeoJSON with the `application/geo+json` type, cache headers on versioned policy maps, and `application/wasm` for the Rhino loader. The existing CityPrompt public host still returned a 6.8 MB CTP GeoJSON without compression when checked. Test these responses on Lux's actual preview URL.

## Classroom acceptance and release

Andrew reviews the Anderson and Beltline workflows and decides the pending catalogue, paid-test and classroom credit questions. Lux verifies its preview using the same saved-project steps in [TEST-PLAN.md](TEST-PLAN.md). Confirm that the frontend `version.json` and API `/health` identify the approved commit, and that `/ready` returns HTTP 200. Exercise report save and PDF, invite and restore, Model Library and Rhino import, policy-layer load, authored export, and the free image and video actions. Collect browser and HTTP evidence on the platform that will serve students.

Log differences in Lux's tracker with the tagged SHA, preview origin, steps and screenshot or response status. Link the matching item in [MASTER-CHANGES.md](MASTER-CHANGES.md). Andrew and Lux confirm readiness before promotion. Use the previously reviewed frontend, API and worker release together for rollback, following the [classroom rollback process](../../deployment/classroom/README.md).
