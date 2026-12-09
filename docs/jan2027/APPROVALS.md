# Andrew's decisions and approvals — January 2027 release

Codex and Claude prepare the evidence for each row. **Only Andrew fills in the Decision column.**
A blank decision means "not approved yet". The default noted in brackets applies at the 31 Dec freeze if there's still no answer.

## Decisions

| # | Question | Package | Evidence (prepared by Codex/Claude) | Decision (Andrew) |
|---|---|---|---|---|
| 1 | Paid video on or off for students in January? [default: off, `CLASSROOM_RELEASE=true`] | V1 | | |
| 2 | Which video controls fail for you? | V1 | | |
| 3 | Render credit policy for the class (per student or group, weekly amount) | P5 | | |
| 4 | Include the building resize branch (`claude/building-resize-pilot`, 32 behind)? [default: no] | — | | |
| 5 | Delete leftover branches five-building / claude-details-live / street-view-live? [default: keep] | MERGE-ORDER | | |
| 6 | Land Use Map Studio drawing controls: confirm or change the proposed list | S8 | | |
| 7 | Site assessment placed at the end of City Data? [default: yes] | S6 | | |
| 8 | Building category labels in bylaw language (table in D2) | D2 | Built by Claude on the release branch as drafted, with one split: Mixed Use is its own category. 9 Dec: Andrew renamed Industrial & Utilities to **Industrial, Utilities & Transit** (CTrain and transit stations are there); works depot and brewery stay where they are. Terms checked in the online bylaw: Single Detached Dwelling, Semi-detached Dwelling, Duplex Dwelling, Rowhouse Building, Townhouse, Multi-Residential Development (in `districtRules.json`); Backyard Suite (s.153.1); Parking Lot – Structure (s.253, so the label stays plain "Parking Structures" and the note names the bylaw use). Ids unchanged. Change any label in `pickerCategories.ts` / `guide.ts` | |
| 9 | Which picker style should January use: exact variant front views, classroom hero renders, or the current approved mix? [default: exact-variant front reference] | D3d | [Contact sheet](../picker-audit/picker-style-comparison.jpg). All 105 default cards and five optional choices resolved a real image. The source mix is 63 variant images, 33 classroom heroes and 14 other published cards. | |
| 10 | Approve routing the renderer to the three existing exact published images, or keep those variants out of the January picker until the references are resolved? | D3e | [Reference gaps](../picker-audit/render-reference-gaps.jpg). Terraced Science Centre, Passage Tower and Folded-Roof Market Hall each have existing exact registered artwork with verified bytes. Reusing those files requires no new image generation. Nine other exact elevations currently resolve through legacy paths. | |
| 11 | Extra at-grade streets from the Lux branch: show to students? [default: no] | D3b | | |
| 12 | Should placed people and animals direct the render at their assigned positions, or should Add details hide People and Wildlife for January? | D6 | The source capture groups both with other landscape detail. The proposal uses ground markers and a figure inventory. The fallback hides the two picker categories while preserving saved projects and the Present Add people control. [Source diagnosis and comparison plan](../FIGURE_RENDER_DIAGNOSIS_2026-12.md) | |
| 13 | Ship park/street reference images in renders? (comparison doc) | P2 | | |
| 14 | Point clouds (PLY/LAS) as site context: a later feature with Lux? | D4 | | |
| 15 | Planning report property value: (a) land-value method by proposed district, or (b) leave out for January | R2 | Assessment data has land area but no floor area (MASTER-CHANGES R2) | |
| 17 | Which Calgary buildings, public art and local icons should we prepare first for the next catalogue review? | D13 | Supply names or locations and any reference images you want used. January keeps the existing selection while this list is pending. | |

## Catalogue approvals (D1)

Each item: trial result, screenshots, model hash. Approval wording goes into the item's promotion package as Andrew's quote.

| Item | Type | Review | Trial | Approval (Andrew) |
|---|---|---|---|---|
| Vancouver Laneway House / Garage Suite | building | [Clay review, model SHA-256](../../tools\catalogue_laneway_house_pilot\evidence\independent-review-v007.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Vancouver Special / Original 1970s | building | [Clay review, model SHA-256](../../tools\catalogue_vancouver_special_pilot\evidence\independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Mile End Cultural Triplex / Cafe Ground Floor | building | [Clay review, model SHA-256](../../tools\catalogue_mile_end_triplex_pilot\evidence\independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| London Crescent Terrace / Bath Stone Grand | building | [Clay review, model SHA-256](../../tools\catalogue_crescent_terrace_pilot\evidence\independent-review-v006.json) | The reviewed GLB matches the hydrated seed by SHA-256. January browser trial pending. | |
| Historical Brick Main Street / Victorian Polychrome | building | [Clay review, model SHA-256](../../tools\catalogue_brick_main_street_pilot\evidence\independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Junction Converted Industrial Loft / Classic Red-Brick | building | [Clay review, model SHA-256](../../tools\catalogue_junction_loft_pilot\evidence\independent-review-v004.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Calgary +15 Connected Tower / Brutalist Concrete Office | building | [Clay review, model SHA-256](../../tools\catalogue_plus15_concrete_pilot\evidence\independent-review-v006.json) | The reviewed GLB matches the hydrated seed by SHA-256. January browser trial pending. | |
| Concert Hall (Modern) / Timber Acoustic | building | [Clay review, model SHA-256](../../tools\catalogue_concert_hall_pilot\evidence\independent-review-v009.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Urban Light Rail Stop / Steel & Glass Shelter | building | [Clay review, model SHA-256](../../tools\catalogue_light_rail_stop_pilot\evidence\independent-review-v002.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Heavy Industrial / Silo Cluster | building | [Clay review, model SHA-256](../../tools\catalogue_silo_cluster_pilot\evidence\independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Waste-to-Energy Plant / Ski Slope WtE | building | [Clay review, model SHA-256](../../tools\catalogue_ski_slope_plant_pilot\evidence\independent-review-v010.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Stephen Avenue pedestrian mall | street (candidate) | runtime review on file | | |
| Median LRT avenue | street (candidate) | runtime review on file | | |
| LRT right-of-way | street (candidate) | runtime review on file | | |
| High-speed rail line | street (candidate) | runtime review on file | | |
| Stormwater Pond & Pathway Loop | park (pilot) | [Runtime review](../../seed/classroom-parks/stormwater-pond-v002/runtime-review.md) | January browser trial pending | |
| Prairie Bowl Skate Park | park (pilot) | [Runtime review](../../seed/classroom-parks/prairie-bowl-skate-v006/runtime-review.md) | January browser trial pending | |
| Parkour & Calisthenics Yard | park (pilot) | [Runtime review](../../seed/classroom-parks/parkour-yard-v004/runtime-review.md) | January browser trial pending | |
| Walled Memorial Garden | park (pilot) | [Runtime review](../../seed/classroom-parks/walled-memorial-v004/runtime-review.md) | January browser trial pending | |
| Community Ball Diamond | park (pilot) | [Runtime review](../../seed/classroom-parks/community-diamond-v005/runtime-review.md) | January browser trial pending | |
| Community Track & Field | park (pilot) | [Runtime review](../../seed/classroom-parks/community-track-v005/runtime-review.md) | January browser trial pending | |
| Village Green Cricket | park (pilot) | [Runtime review](../../seed/classroom-parks/village-cricket-v003/runtime-review.md) | January browser trial pending | |
| Calgary Prairie Plaza | park (pilot) | [Runtime review](../../seed/classroom-parks/prairie-wind-plaza-v006/runtime-review.md) | January browser trial pending | |
| Clover Neighbourhood Park | park (pilot) | [Runtime review](../../seed/classroom-parks/clover-neighbourhood-v005/runtime-review.md) | January browser trial pending | |
| Prairie Sports Complex | park (pilot) | [Runtime review](../../seed/classroom-parks/prairie-sports-complex-v003/runtime-review.md) | January browser trial pending | |
| Creekside Mini Golf | park (pilot) | [Runtime review](../../seed/classroom-parks/creekside-mini-golf-v007/runtime-review.md) | January browser trial pending | |
| Boulder Block Park | park (pilot) | [Runtime review](../../seed/classroom-parks/boulder-block-park-v004/runtime-review.md) | January browser trial pending | |
| Prairie Pollinator Meadow | park (pilot) | [Runtime review](../../seed/classroom-parks/prairie-pollinator-meadow-v004/runtime-review.md) | January browser trial pending | |
| Street cross-section builder | feature | — | | |
| Intersection fixes | feature | — | | |

For each newly approved and prepared building, Lux can preflight from the repository root with `python tools/seed_model_library.py --rlasm-clay-only --candidate <candidate> --dry-run`. Run the same command without `--dry-run` in the approved preview environment, then run it with `--verify` and check `python scripts/check_model_library_storage.py --require-catalogue`. The model hash, runtime trial and approval must all refer to the same revision. See the [Lux handoff](LUX-RELEASE-PROCESS.md).

## Paid usage log

| Date | Item | Provider | Count | Approved by Andrew |
|---|---|---|---|---|

## Bridge approach source

D3c. Confirm the approach street classification for both road bridges and the governing revision and clause of Calgary Transit’s LRT Design Guidelines Manual for the rail bridge approaches. The V footbridge has ground-level doors facing inward, so review a separate path connection design before exposing automatic snapping for that bridge. A step-free alternative for stair bridges needs a reviewed connection to the elevated deck. The January classroom roster should use the D3c fallback for bridges that still lack a verified ground-level connection. [Bridge rules and evidence](research/D3C-BRIDGE-RAMP-RULES.md)
