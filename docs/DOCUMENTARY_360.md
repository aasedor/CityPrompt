# Paid Documentary 360° in Present

This release candidate changes the project editor. The Bow River homepage tour is independent.

## Student workflow

Open **Present → 360°**, place a camera on the map, set its height and review the live preview. The price on **Generate 360°** comes from the server. **Confirm render** authorizes one paired panorama. The preview itself is local and free. A student can cancel while capturing. After the upload is accepted the image worker continues even if the tab closes. Return to the pin or **Project Renders** to compare the two views. Both are AI interpretations. The date of the underlying map imagery is unknown.

An earlier two-style view can still play both of its saved styles. Regenerating it preserves the old entry and makes a new Documentary version. A version 1 client cannot authorize a new paid render. It must refresh.

## Rendering and accounting

* The camera captures north, east, south, west, zenith and nadir at the same eye. Each 1536 px square uses a 104° lens for overlap. The proposed and unmasked existing frames are independent. The project design hash, elevation, bearing and map attribution travel with the capture.
* The project endpoint accepts version 2 with an explicit matching credit total. A request UUID identifies retries. Twelve photographic edits at the app's existing 26 credits per Sunburst edit make **312 app credits** for the comparison. App credits do not measure the provider invoice. Admin and studio exceptions follow the existing billing policy.
* The existing Direct 3D queue enforces project access, active limits, trial allowances, user balance, classroom budget and global daily cap. A trial permitting fewer than 12 images cannot run a complete pair. The worker verifies access to `gpt-image-2.6-sunburst` before reserving credits. There is no model substitution.
* Each request uses a single source at high quality with a 1376 × 1376 PNG target. Up to three requests run concurrently. The next group waits for every previous response to pass validation. The queue holds IDs only. Source bytes, output originals, prompts, hashes, usage and request IDs stay in private attempt storage.
* Separate projections blend each side's overlap into six 1024 px viewer faces. The 400 × 300 thumbnail uses the proposed output at the initial bearing and pitch. The gallery index and completed status commit together. Failed work cannot publish raw captures or a partial panorama.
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

Before a public release, review the 312-credit price and obtain approval for one real paid comparison on a saved project. Check the actual engine access, usage, latency, seams, poles, landmarks, attribution, independent existing scene and both sides of the divider at multiple zoom levels. Confirm that the image worker has enough time and memory for four groups of edits. The queue sets 735 and 795 second soft and hard limits for this job only. Check API and worker compatibility before enabling the new frontend. There is no new database migration. A full rollback to a version 1 reader will not display version 2 views. Retain the dual reader and pause submissions if rollback is needed.
