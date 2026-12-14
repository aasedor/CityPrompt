# Bow River model

These eleven layers are a reduced copy of the CityPrompt Rivers District interactive study. They share one local grid in metres (east, north, height). The camera targets live in `axonCamera.ts`. The documentary panoramas have a different projection and cannot supply depth for this view.

The context uses [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [City of Calgary open data](https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa). Retain the visible credits when embedding this model. The existing setting is an illustrative baseline from the study. Small details are simplified and the proposal represents a planning scenario.

## Updating the study

Use the matching district exports together (`context.json`, `context.bin.gz`, `design.json`, `design.bin.gz`, `detail.json`). Preserve the origin, the surface flags and the phase of each mesh. Shared buildings and ground use phase 0. Baseline-only structures such as the Saddledome use 1 and the proposal uses 2. Trees include all three phases. Files can contain several phases. Use the phase field for both geometry and shadows.

Each `.mesh` is a gzip member served as binary data. The client handles decompression. The payload begins with `CP3D` and a little-endian uint32 record count. Each record has four little-endian uint32 fields for vertex or tree count, index count, phase and encoding. Encoding 1 stores tree instances. Encodings 0 and 2 use quantized vertex arrays, surface colours and indexed triangles, with a coarser horizontal grid for land. See `districtGeometry.ts` for the decoder.

When replacing layers, check all nine presets in both styles. Orbit and zoom in Compare, inspect both slider extremes and confirm the divider matches the two full views. If a layer fails, both sides must return to Documentary.
