# Generate Building · admin pilot

In an owned project, open **Design → Generate Building** directly on the toolbar. The legacy building creator is retired for everyone. Existing models remain available in saved projects. The server checks the signed-in admin or cofounder role, active account and project ownership. A shared editor cannot submit a job, fetch files or browse its private history. A placed GLB and thumbnail follow the usual project permissions. No catalogue or database migration is involved.

## What the pilot does

- Begin with a description, JPEG, PNG or WebP photographs, images of plans or elevations, or a modification. Input is limited to six files, 8 MiB each and 16 MiB in total. The API decodes, resizes and flattens images before use. Export PDFs as images first.
- Supply dimensions when known. The validated recipe determines floor count, window grid, entrance, roof and materials. A catalogue entry supplies descriptive context. A prior generated model in the same project can supply an editable recipe.
- The worker asks Astra for structured data. Only fixed application code compiles geometry. Blender saves an editable scene and full and district GLBs. Each GLB is reimported. Ten inspection views of the full export, independent GLB validation and a visual review inform acceptance.
- Successful results appear under **Buildings → Your models**. The generator history offers placement, both GLBs, the editable Blender file with packed textures, recipes, reports and inspection views. The history lists the last 20 jobs for the project.
- Simple forms are the starting point. The generator has limited support for ornate façades, complex roofs and irregular floor plates. All three December 16 photo-only trials failed automated review. A controlled recipe verifies construction and delivery only. Check likeness and site contact separately.

## Release settings

Keep the existing API, image worker and static site. Configure the following opt-ins in the existing services. No new compute plan or Docker daemon is needed.

| Service | Settings |
| --- | --- |
| API | `ASTRA_BUILDING_ENABLED=1`, `ASTRA_BUILDING_CREDIT_CAP=380`. Set `ASTRA_BUILDING_MONTHLY_CREDITS=1000` for one shared admin and cofounder allowance per UTC month. It defaults to zero. Set `STUDIO_PARK_MONTHLY_CREDITS=1000` for a separate park allowance. Existing public design edits use `STUDIO_PUBLIC_MONTHLY_CREDITS`. All paid requests still require personal credits. |
| Image worker | `ASTRA_WORKER_BLENDER=1`, `ASTRA_BUILDING_ENABLED=1`, `ASTRA_BUILDING_CREDIT_CAP=380`. Rebuild the Docker image for the worker flag to take effect. |
| Frontend | `VITE_ASTRA_BUILDING_GENERATOR=1`. The build only forwards this public switch. |

Both backend services need the same database, Redis, private storage and configured OpenAI access. Leave research off. The production pilot uses the default Astra model and offers Quick (120 credits, no revisions) and Standard (380 credits, up to one correction). Premium (780 credits) is excluded by the cap. The quote reserves the maximum. Settlement charges successful work on recorded usage, returns unused credits in the same allowance period and records provider spend even after a failed review. Unknown provider outcomes remain held for reconciliation. Do not replay a paid job.

## Isolation and availability

The image worker keeps its existing queues and subscribes to `astra-architecture` at startup. Before a reservation, a short-lived, data-free probe checks the queue, available memory, disk and the isolated Blender executable. The shared transaction lock serializes admission, limiting outstanding architecture jobs to one. The worker checks role, ownership and availability again.

The worker-only Docker build assembles a separate Debian filesystem. A low-priority process enters it with an unprivileged ID, an explicit environment, no application directory, no provider credentials and no mounted process filesystem. A seccomp filter denies network sockets. Resource limits, a memory monitor, an output budget and a timeout bound each build. A failed isolation check closes admission. Never mount the host Docker socket. Uploaded files and provider-generated code do not run in Blender.

The local development path without `ASTRA_WORKER_BLENDER` still runs a separate, networkless Docker container. An offline check from the repository root uses an unused output directory.

```sh
docker build -t cityprompt-blender:pilot backend/app/architecture/worker
cd backend
python -m app.architecture.benchmark app/architecture/fixtures/brownstone.json ../artifacts/architecture-pilot
python -m pytest tests/test_astra_generator.py tests/test_user_generated_models.py tests/test_glb_import.py -q
```

For a worker rehearsal, build from the repository root with `docker build --build-arg ASTRA_WORKER_BLENDER=1 -f backend/Dockerfile.render -t cityprompt-architecture-worker .`. Run the benchmark in that image with the same worker flag, a writable output directory and a 2 GiB cgroup limit. Inspect the GLB and views. Separately test an editor account, worker absence, cancellation, settlement and save/reopen before broader use.

## Deployment and rollback

Deploy API, worker and frontend in order. Confirm the same release commit and API readiness. Verify the worker probe before the first paid request. If necessary disable admission by setting `ASTRA_BUILDING_ENABLED=0` on the API first. Keep history accessible while existing jobs finish. Drain the queue before reverting worker code. Remove the frontend switch to hide the pilot. Reconcile uncertain jobs against provider receipts before retrying. Retain the restricted pilot until failure handling, storage lifecycle and representative visual results have been reviewed.
