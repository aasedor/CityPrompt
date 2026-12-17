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


## Optional 360° context experiment

The API and worker default to the single-image edit above. Set `DOCUMENTARY_360_CONTEXT_ENABLED=true` in both processes in a local trial to offer the `wide-overhead-1` capture. Leave the existing Direct 3D credentials and allowance checks in place. The 360° confirmation discloses the additional images. The standard capture remains valid. The option does not affect other image tools.

1. Capture the six pairs and visibility masks first. Then point a seventh camera down with north at the top and a 90° field of view. Set its height above the site to the larger of 300 m and twice the pin height. Wait for map detail and capture the proposed scene at 1024 × 1024. Append one JPEG after the six masks. The same 24 MiB source cap applies. Reject a missing or mismatched reference before billing.
2. On the worker, project the six proposal frames into six 896 × 896 reference views. Use 132° at the original eye, with each direction and up vector unchanged. Send the exact 104° target first, the corresponding wide view second and the north-up overview third. Record both reference hashes with each result. The original proposed frames and reference images include surrounding map data.
3. Keep the six output requests, confirmation price and saved viewer layout unchanged. Extra image inputs can increase provider cost. Keep the new references out of the panorama assembly. An older request without the context field retains its original hash. Disable the option only after draining contextual jobs.

For a paired comparison, verify the pin, project revision, design, 12 camera images and six masks against a saved baseline. Replaying prior responses should reproduce the complete saved binary. This tests assembly only. To judge whether references improve model behaviour, compare newly authorized raw edits before masking at the same bearing, then check the final protected views for geometry drift, reflections, false water, lawn colour and seams. Check usage receipts separately. A wider field alone cannot reveal a building behind another structure.

## Local full-scene experiment

### Optional geographic guidance

Enable `DOCUMENTARY_360_GEOGRAPHY_ENABLED=true` alongside `DOCUMENTARY_360_TILES_ENABLED=true` on a local API and worker. Both switches default off. The confirmation discloses the optional lookup. It adds no edits or overhead images. Use only imagery cleared for the intended processing.

The worker sends a rounded bounding rectangle to Open Calgary, without project IDs, photos or user details. It checks [city coverage](https://data.calgary.ca/Base-Maps/City-Boundary/erra-cqp9), [building roof outlines](https://data.calgary.ca/Base-Maps/Buildings/uc4c-6kbd) and [hydrology](https://data.calgary.ca/Environment/Hydrology/47bt-eefd) once per job. It uses the four 104° horizontal capture axes and a 500 m range. The viewer opening bearing does not rotate those axes. A mapped roof larger than or equal to 40 m² along the centreline can guide the model. Map intersections do not prove visibility. Proposed geometry and visible surfaces take priority. The poles receive no horizontal advice.

Only the direction-specific text enters the provider prompt. The worker saves the facts in private receipts and the gallery record, with [City attribution](https://data.calgary.ca/stories/s/Open-Calgary-Terms-of-Use/u45n-7awa). Missing, incomplete or unavailable data skips guidance. Before rollout, check additional sites with real water and measure multi-face continuity. The Westbrook pilot covered one proposed face only.

### Full-scene capture

The optional `DOCUMENTARY_360_TILES_ENABLED` flag defaults to false. Enable it on a local API and image worker together to quote `wide-tiles-1`. This takes precedence over the overhead experiment. Drain active work before switching modes. There is no change to street renders, ordinary image jobs, prior gallery entries or the public site.

* Both the existing site and proposal receive full-scene Documentary treatment, including the surrounding Google 3D tiles. The client shows the price for **12 edits and 312 app credits** before capture. A six-edit confirmation cannot authorize a 12-edit submission. This is a different and potentially more expensive job. A provider dollar cap is independent of app credits.
* The upload has the usual six JPEG pairs and six masks. The worker creates each 132° reference exclusively from the corresponding side at the same camera centre. There is no overhead image. Existing views receive neither project geometry nor references from the proposal. Each of the 12 outputs has its own source and reference hashes. The worker reserves the whole cost once and sends groups of at most three.
* The renderer checks for a consistent translation of well-distributed matching features, then aligns the frame within the available overlap. It does not deform individual objects. Both sides use the same seam search. The proposal mask still anchors flat material colours. A featureless pale sky and large local luminance or colour conflicts favour the original capture. The remaining tile surfaces receive the generated detail. The viewer labels both sides as AI interpretations and retains the map attribution.
* The checks cannot prove that the AI preserved every landmark, vehicle or sign. Check parking, ground, horizon, gaps, and rooflines at the saved pin. Reject visible movement or invented geometry. Use overhead imagery separately for human review. The Westbrook overhead trial copied miniature rooftops onto grass. A replay with stored image responses verifies assembly and playback only. A fresh trial of the changed provider instructions requires separate authorization.
