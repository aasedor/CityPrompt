# Student 3D performance trial

The starting point is deployment-version at 1f59c31. Max estimated that his project became slow at around nine buildings with multiple roads and paths. His exact project, browser trace and hardware were unavailable. This branch changes the normal editor and is independent of the intersection and model import trials.

## What was reproduced

In a React DOM rehearsal with a prepared site, nine generated building meshes and four road/path records, twelve changes to one road caused 108 repeated building landscape preparations. With this change the same sequence caused zero. Both versions prepared nine buildings on first load. Median synchronous update time in this isolated rehearsal fell from 14.0 ms to 0.4 ms. The committed regression tests also cover moving a building outside the prepared boundary and regenerating a compiled landscape texture when building placement changes.

At device pixel ratio 1, all three quality presets previously selected the same resolution. Economy now renders 75% of the view width and height, removing approximately 44% of pixels from its main screen buffer. Current-view stills taken in Economy will also have lower resolution. Open **3D detail** in the project editor for the buffer size, frame timing, slow frames and resource counts. Allocated texture counts measure objects, not GPU bytes.

## Isolated catalogue rendering trials

A Chromium WebGL scene used the repository's assembled contemporary midrise model, four simple road/path strips, one fixed camera route and shared model resources. The view was 640 by 400 CSS pixels at 0.75 pixel ratio. The software-rendered trial synchronized each frame with a pixel readback. The time below is the third fastest of four measured frames following an unmeasured first render. It is useful for comparing these trials only. It excludes interactive map tiles, normal editing interactions and persistence.

| Scene | Draw calls per frame | Triangles drawn per frame | Synchronized frame time |
|---|---:|---:|---:|
| One authored midrise | 2,528 | 189,754 | 256 ms |
| Nine authored midrises | 22,688 | 1,707,018 | 2,190 ms |
| Nine midrises with meshes joined offline | 350 | 1,707,018 | 2,174 ms |
| Nine midrises with optical transmission disabled on two glass materials | 11,344 | 853,509 | 946 ms |

An earlier nine-building run at pixel ratio 1 crashed the headless Chromium page. The cause was undetermined. The successful short runs at 0.75 do not demonstrate sustained stability. The mesh-joining and glass experiments are diagnostic variants only. The branch ships the existing catalogue assets. Before choosing a cheaper working-view material, compare glass from street level and from above, verify doors and picking still work, and preserve original materials for high-quality captures.

## Repeat the isolated test

From frontend with the usual project dependencies and the actual model downloaded through Git LFS:

```sh
npx playwright install chromium
node scripts/benchmark-building-view.mjs public/families/contemporary-midrise-residential/contemporary-midrise-residential_assembled.glb authored 9
node scripts/benchmark-building-view.mjs public/families/contemporary-midrise-residential/contemporary-midrise-residential_assembled.glb no-transmission 9
```

Use 1 instead of 9 for a single-building comparison. The script prints the renderer identity and individual frame times. Set SOFTWARE_GL=1 for the software-rendered setup. PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH can point to a local Chromium installation. Keep GPU acceleration and browser settings identical for comparisons.

## Classroom release test

1. On the least powerful supported student laptop, record the laptop, GPU, browser, display resolution, and a clean project name. Start the local app normally. Use a copy of Max's project if available and retain the untouched original for repeat runs.
2. Build a second project through the ordinary catalogue. Place one, three, then nine mixed buildings, including a midrise and a retail building. Draw two roads and two paths. Save and reload at each milestone. Record load time and compare object positions and counts after reload.
3. At nine buildings, capture a browser Performance trace with the settings dialog closed. Orbit and zoom over the whole site, draw a curved road, connect another road, move a building, undo, then save. Repeat with the same camera and edits in Economy and Balanced. Check the in-app diagnostic counts from the same viewpoint. Record the browser and GPU process memory from the browser task manager where available.
4. Continue adding, deleting and replacing buildings and roads for 30 minutes. Revisit the original viewpoint every five minutes and record stalls, memory trends, WebGL context losses and lost edits. Reopen the saved project in a fresh tab.
5. Proposed release gate: complete the full workflow without a crash, context loss or lost edit. On the nine-building scene, aim for 95% of frames during a warmed-up camera orbit to finish within 33 ms. Investigate repeated stalls over 100 ms during drawing and any sustained growth across add/delete cycles. Record cold load separately. Repeat on a second representative student device.

Next engineering trial: compare a low-cost glass material and distance-based building detail in the complete editor using the same device, camera and mixed project. Keep the original high-detail capture and inspect the street-level result. Profile texture residency separately using nine distinct models since cloning a model shares its textures.
