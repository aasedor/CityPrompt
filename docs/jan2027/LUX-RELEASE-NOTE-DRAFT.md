# Draft: note to Lux Modus for the January 2027 release

Andrew edits and sends this after the release is merged to `deployment-version` and live on cityprompt.ca. Fill in the bracketed parts.
Remove any item that didn't survive testing. Don't include tester names or the feedback files.

---

Subject: CityPrompt January 2027 release: changes and what to check on your copy

Hi [name],

The January 2027 CityPrompt release is now live on cityprompt.ca ([link]). It is merged on `deployment-version` at [commit].
It includes your branch's work (import formats, junction rules, street sections) together with the classroom updates below.
Could you compare it with your copy? The checks at the end are the ones most likely to differ.

**Site**
- The Site menu is reorganised into Site Context, Land Use and Policy. Calgary Transit moves to Site Context, and public data is split
  into Demographic Data and City Data.
- New Street types layer (City Street Centreline `CTP_CLASS`).
- Demographic Data shows population, age shares and density for nearby communities.
- Building permits are coloured by status. Permits at one address are grouped into one marker.
- Clicking a land-use district now opens its rules first (height and uses with bylaw sections).
- "Zoning map studio" is renamed Land Use Map Studio. GIS import (zipped Shapefile, GeoJSON) is visible in Site Context.
- Site boundary corners can be removed one at a time.

**Design**
- Building categories use Land Use Bylaw terms. Streets are grouped by TAC class (Freeways, Arterials, Collectors, Local Roads,
  Special Roads).
- Building import adds Collada (.dae) and single-file glTF alongside GLB, OBJ, FBX and Rhino 3DM.
- Export: a ZIP with DXF, GeoJSON and an SVG plan, on Calgary 3TM, UTM 11N or local metres. It contains only authored design, never
  Google 3D Tiles content.
- Moving an object no longer changes its rotation. An exact-distance move is added.
- Map cleanup asks before applying, offers Undo, and saves a project version first.
- New ground surfaces stand out until a finish is chosen. Pathways allow tighter curves.

**Present and collaboration**
- Versions: save a named version, restore (the current state is backed up first), save as copy. Daily automatic backups.
  A notice appears when a groupmate has saved changes.
- Planning report: adds FAR, units per hectare and open space share. [Add the outcome of the report fix.]
- Plan legend groups repeated categories. Error messages stay until dismissed. A tip appears on devices with slow 3D graphics.
- "Render this view" is removed from Design. Image export lives in Present.

**What your deployment needs**
1. Database: run migrations to head. The new migration is `034_project_versions`.
   Planning reports need `029_student_reports`, so please confirm it has run on your database.
2. Git LFS: the policy-map images (`frontend/public/policy-maps/**/*.webp`) and 3D models are LFS files. If LFS sync is still blocked
   on your side, the policy maps will half-load and some models will be missing. Please check that `overview.webp` is an image and
   not a 132-byte text pointer.
3. Web server: we now compress JSON/GeoJSON and cache the versioned policy-map folders for a year. The equivalent nginx lines:

   ```nginx
   gzip on; gzip_vary on; gzip_comp_level 6; gzip_min_length 1024;
   gzip_types application/json application/geo+json application/javascript text/css text/plain image/svg+xml;
   location ^~ /policy-maps/ {
       try_files $uri =404;
       add_header Cache-Control "public, max-age=31536000, immutable";
       location ~* \.geojson$ { default_type application/geo+json; try_files $uri =404;
                                add_header Cache-Control "public, max-age=31536000, immutable"; }
   }
   ```
   On our test, the 5A transport map dropped from 6.8 MB to 1.7 MB.
4. `.wasm` must be served as `application/wasm` (used by the Rhino import).

**Quick comparison checks on your copy**
- Site step order and the Street types layer.
- Policy map overviews appear (LFS).
- Versions: save and restore on a test project (migration 034).
- Planning report generates (migration 029, seeded policy documents).
- Import a .dae building.

Thanks,
Andrew
