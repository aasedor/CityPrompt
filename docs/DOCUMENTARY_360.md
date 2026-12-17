# Paid Documentary 360° in Present

This release candidate changes the project editor. The Bow River homepage tour is independent.

## Student workflow

Open **Present → 360°**, place a camera on the map, set its height and review the live preview. The price on **Generate 360°** comes from the server. **Confirm render** authorizes one paired panorama. The preview itself is local and free. A student can cancel while capturing. After the upload is accepted the image worker continues even if the tab closes. Return to the pin or **Project Renders** to compare the two views. The existing side uses the captured 3D map. The proposed side applies AI detail only to the visible design. The map date is unknown. Surface and vehicle defects in the original tiles remain visible.

Earlier two-style views (v1) and AI on both sides (v2) still play as originally saved. Regenerating preserves the old entry and uses the original eye, ground datum and bearing. Only the v3 capture contract can authorize a new paid render. Refresh an older client before confirming.

## Rendering and accounting

* The camera captures north, east, south, west, zenith and nadir at the same eye. Each 1536 px square uses a 104° lens for overlap. The proposed and unmasked existing frames are independent. The project design hash, elevation, bearing and map attribution travel with the capture.
* The browser synchronously redraws the same camera with proposal objects hidden and tile clipping unchanged. Comparing those pixels against the proposal before compression identifies visible design including cutouts. A separate pass removes the spatial mask for the existing map. The upload contains 12 interleaved JPEGs followed by six row-major visibility masks, one bit per source pixel, most significant bit first. A missing, malformed or entirely empty set of masks fails before billing.
* The project endpoint accepts version 3 with an explicit matching credit total. A request UUID identifies retries. Six proposed views at 26 credits each cost **156 app credits**. The existing side incurs no provider charge. App credits and provider invoices use different units. Admin and studio exceptions follow the existing billing policy.
* The existing Direct 3D queue enforces project access, active limits, trial allowances, user balance, classroom budget and global daily cap. A trial permitting fewer than six images cannot run a complete pair. The worker verifies access to `gpt-image-2.6-sunburst` before reserving credits. There is no model substitution.
* Only the six proposed frames are submitted. Each request uses a single source at high quality with a 1376 × 1376 PNG target. Up to three requests run concurrently. The next group waits for every previous response to pass validation. The queue holds IDs only. Source bytes, output originals, prompts, hashes, usage and request IDs stay in private attempt storage.
* Each side has six 1024 px viewer faces. All rays sample their own native capture. The proposal uses a mask that feathers inward. The worker anchors uniform material colours to the original palette and smoothly weights the shared angular coverage. When two edits disagree, the worker finds a continuous path through the closest matching pixels in the shared field of view. The two cameras use complementary weights along this path. A wider colour correction reduces exposure changes separately from the narrow transition across railings and windows. Extreme disagreement shifts the result toward project geometry. Outside the mask the 3D pixels survive up to final JPEG encoding. Compression can affect pixels next to an edge. The 400 × 300 thumbnail uses the proposed output at the initial bearing and pitch. The gallery index and completed status commit together. Failed work cannot publish raw captures or a partial panorama.
* The worker never replays a running job. If a batch stops after dispatch, the existing reconciliation path restores student credits once and conservatively retains the possible provider cost against the daily cap. Check the private attempt and provider records before any new paid submission. Broker recovery redelivers only jobs that have not started.

## Local verification and release

Run the following with a disposable PostGIS database, Redis and S3-compatible test bucket. Set `CITYPROMPT_TEST_DATABASE_URL`, `CITYPROMPT_TEST_REDIS_URL`, `REDIS_URL`, `CITYPROMPT_TEST_S3=1` and the matching S3 settings for local services only. The HTTP provider in the tests is simulated.

```sh
# backend
python -m pytest -q tests/test_views360.py tests/test_render_attempts.py tests/test_render_attempt_admission.py tests/test_render_trial.py tests/test_video_appearance_jobs.py
# frontend
npx vitest run src/features/presentationStudy/
npm run type-check
```

The local run used Chrome on an RTX 5060 with the project picker, capture code and saved viewer, a synthetic WebGL scene, a disposable user, FastAPI, Celery, PostgreSQL, Redis and MinIO. It verified a single reservation, recovery after a mid-job refresh, both slider extremes, mobile sizing and reopening. The test double returned test patterns. It cannot establish photographic fidelity, provider latency or real billing.

For a public release, drain any older queued jobs before switching the API, worker and frontend together. Review the price and classroom allowances, inspect saved views at several heights and verify other sites with thin objects, sloped terrain, vegetation and glass. Check natural map defects independently of AI output. The queue keeps the existing soft and hard time limits. No database migration is required. Retain a reader for all three saved versions if submissions are paused.
