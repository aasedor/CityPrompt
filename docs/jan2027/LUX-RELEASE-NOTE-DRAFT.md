# Draft release note for Lux Modus

Andrew sends this note after reviewing the candidate and confirming the release tag, commit and preview URL.

**Subject** CityPrompt January 2027 classroom release for Lux Modus review

Hi Lux Modus team,

Please review the January CityPrompt release for Urban Studies 451, which starts on 8 January 2027. The candidate is on [codex/jan2027-release](https://github.com/aasedor/CityPrompt/tree/codex/jan2027-release). Andrew will send the approved `deployment-version` commit and release tag after review. Your integration target and preview checklist are in the [Lux release process](LUX-RELEASE-PROCESS.md).

## Student workflow

- Site groups its tools under Site Context, Land Use and Policy. The Street types layer uses the City's street centreline classifications. Click a community polygon in Demographic Data to open its 2021 Census profile, including population, density and age groups. Permit markers show status and group permits at the same address.
- District cards group uses, setbacks, limits, parking and approvals in five dropdowns. MDP, CTP and proposed Calgary Plan overlays open with the official map sheet. Foreground buildings occlude the map sheet on tilted views. A complete set of visible detail tiles can display while the citywide overview is downloading. The optional city transit vectors use ground elevation. Land Use Map Studio lets students assign proposed districts and draw their own areas. Six local area plans now cite their enacted Limited Scale amendments and retain the edition of the underlying map.
- Design groups street options by TAC class and supports editing individual elements of a cross-section. The building importer supports GLB, single-file glTF, OBJ, FBX, Collada and Rhino 3DM. Students can download one authored DXF, GeoJSON, SVG, PDF or GLB directly or combine selected formats in a ZIP. Its 3D model uses an authored flat site datum.
- Present offers free PNG export, free video preview and Walk under the January classroom setting. The Image panel docks beside the desktop view so students can frame what they will capture. Help follows the Site, Design and Present sequence through the planning report, sharing and versions.
- A teammate notice covers saved drawings and scene detail revisions. Share offers a view-only presentation link. Versions supports named checkpoints, a backup before restore and Save as copy.
- The Planning report includes FAR, residential units per hectare and open-space share when measurements are available. Our reproduction on a migrated local database returned HTTP 422 for an optional park-access snapshot with no saved sources. The repaired request omits that snapshot and saved successfully. The selected saved report opens the browser's Print / save PDF dialog. In the final Anderson trial the report saved at HTTP 201 and the exported HTML printed to six A4 pages. Setbacks and parking link to the current bylaw for manual checks when parcel or stall evidence is missing.

## Before classroom acceptance

The local review includes three private indoor waterparks. Their model files and development opt-in are separate from the student release. Eight additional catalogue GLBs are on the release branch in Git LFS. All eight match their independent-review hashes. Four have sufficient evidence to enter the student trial. Andrew signs off on each model after its trial. The catalogue row in the [release table](PROGRESS.md#item-by-item-status) identifies what remains.

In the local student workflow, a continuous 121.9 m walk crossed both ramps of a steel truss from a low bank to a 4.9 m terrace. Both elevations survived reopening. Exit Walk worked with a mouse at tablet width and a touch tap at phone width. All six building-import formats passed placement and reopening on Anderson. A projected shapefile imported in Site Context retained its surveyed corners after reopening on Beltline. The numeric transform controls kept an Anderson cottage centred through rotation. A separate map cleanup required confirmation and saved an automatic backup, and Undo restored the original map. Compare styles now opens from the loaded Render panel, and a late save response can be confirmed against the saved project without repeating the edit.

1. Hydrate Git LFS for the tagged candidate. Run the [hosted frontend build](../../scripts/build_hosted_frontend.py) and the hydrated runtime asset check. Verify actual model and policy image bytes on the Lux preview. The two hosts need the same asset revision, Model Library records and storage objects.
2. On a backed-up preview database, run `python -m alembic upgrade head` from `backend`. Verify that `029_student_reports` ran and that the current revision is `034_project_versions`. Both were verified on our local scratch database. Add any missing approved Model Library bindings and the Calgary policy corpus using the [release process](LUX-RELEASE-PROCESS.md).
3. Apply the classroom configuration, including `CLASSROOM_RELEASE=true` and `DIRECT_3D_JOBS_ENABLED=true` for the January default. Set the class credit policy after Andrew confirms it. Verify `/ready` and the frontend and API revision on your own preview. Share links should use your preview origin.
4. Verify Rhino's loader serves `application/wasm`. Check `application/geo+json` and gzip on the 5A transport map and immutable caching for versioned policy assets. The local nginx check compressed that map from 6.8 MB to 1.7 MB. The existing public host returned the uncompressed file when checked, so the Lux preview needs a direct response check. [Classroom nginx config](../../deployment/classroom/nginx.conf)
5. On the same preview, try a sourced district card, one authored street section, one real model import, the authorized export formats, an editor invitation and restore, a new Planning report and PDF, and the free image and video actions. Beltline’s local trial reopened a WGS84 GeoJSON reference and completed all nine Help steps on desktop and phone. An authored-only four-second native flight played and scrubbed in Chrome. Test closer camera routes and hardware-accelerated timing on your preview. The local deployment still reports a frozen starter-package mismatch on readiness. Record the preview SHA and any differing result in Lux's tracker. [Test plan](TEST-PLAN.md) and [local evidence](TEST-REPORT.md)

Thanks,

Andrew
