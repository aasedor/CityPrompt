# Andrew's decisions and approvals — January 2027 release

Codex and Claude prepare the evidence for each row. **Only Andrew fills in the Decision column.**
A blank decision means "not approved yet". The default noted in brackets applies at the 31 Dec freeze if there's still no answer.

## Decisions

| # | Question | Package | Evidence (prepared by Codex/Claude) | Decision (Andrew) |
|---|---|---|---|---|
| 1 | Paid video on or off for students in January? If on, what per-student cap? [default: off, `CLASSROOM_RELEASE=true`] | V1 | The scratch server used the classroom flag. Chromium showed Video preview · free and the Walk button in Present. Confirm the chosen switch on Andrew's and Lux's hosts before release. | |
| 2 | Which video controls fail for you, on which device, and at what step? | V1 | The current route editor moves a point by selecting it and clicking the new location. It stores up to 24 screen-space points. Dragging, 3D ground routes, height, speed and scrubbing still need an agreed scope. | |
| 3 | Should the class allowance be per student or per group, and how many CityPrompt render credits should be available each week? | P5 | The current standard account allowance is 1,000 credits per seven days per account. Free PNG export appears before the paid action in Image. A group allowance needs a sharing and enforcement rule before either host changes its configuration. CityPrompt credits measure app usage. Provider test budgets are in USD. | |
| 4 | Include the building resize branch (`claude/building-resize-pilot`, 32 behind)? [default: no] | — | | |
| 5 | Keep the five-building, claude-details-live and street-view-live branches, or name the branches you approve for later deletion? [default: keep] | MERGE-ORDER | The Street View branch's `ed1efef92` has no patch-equivalent in the fetched `deployment-version` history. The later opt-in implementation is present in `7e89e6814` and `75966a015`. Eight of the original touched paths still differ from the newer branch. Review those differences before deleting the Street View branch. | |
| 6 | Land Use Map Studio drawing controls: confirm or change the proposed list | S8 | Parcel rezoning, globe corner editing, reachable drawing controls and 1.5 m snapping are available for review. Should splitting an area be added to the January scope? | |
| 7 | Site assessment placed at the end of City Data? [default: yes] | S6 | | |
| 8 | Building category labels in bylaw language (table in D2) | D2 | Built by Claude on the release branch as drafted, with one split: Mixed Use is its own category. 9 Dec: Andrew renamed Industrial & Utilities to **Industrial, Utilities & Transit** (CTrain and transit stations are there); works depot and brewery stay where they are. Terms checked in the online bylaw: Single Detached Dwelling, Semi-detached Dwelling, Duplex Dwelling, Rowhouse Building, Townhouse, Multi-Residential Development (in `districtRules.json`); Backyard Suite (s.153.1); Parking Lot – Structure (s.253, so the label stays plain "Parking Structures" and the note names the bylaw use). Ids unchanged. Change any label in `pickerCategories.ts` / `guide.ts` | |
| 9 | Which picker style should January use: exact variant front views, classroom hero renders, or the current approved mix? [default: exact-variant front reference] | D3d | [Contact sheet](../picker-audit/picker-style-comparison.jpg). All 105 default cards and five optional choices resolved a real image. The source mix is 63 variant images, 33 classroom heroes and 14 other published cards. | |
| 10 | Approve routing the renderer to the three existing exact published images, or keep those variants out of the January picker until the references are resolved? | D3e | [Reference gaps](../picker-audit/render-reference-gaps.jpg). Terraced Science Centre, Passage Tower and Folded-Roof Market Hall each have existing exact registered artwork with verified bytes. Reusing those files requires no new image generation. Nine other exact elevations currently resolve through legacy paths. | |
| 11 | Extra at-grade streets from the Lux branch: show to students? [default: no] | D3b | | |
| 12 | Should placed people and animals direct the render at their assigned positions, or should Add details hide People and Wildlife for January? | D6 | The source capture groups both with other landscape detail. The proposal uses ground markers and a figure inventory. The fallback hides the two picker categories while preserving saved projects and the Present Add people control. [Source diagnosis and comparison plan](../FIGURE_RENDER_DIAGNOSIS_2026-12.md) | |
| 13 | May we run six park and street comparison images using Gemini Nano Banana 2.1 at a USD 1.00 cap? After reviewing the pairs, should January add those references or keep building references only? | P2 | Original 3D sources were checked for aerial and oblique views. The six calls are estimated at USD 0.26–0.45. [Reference experiment](../RENDER_REFERENCE_WIRING_2026-12.md) | |
| 14 | Point clouds (PLY/LAS) as site context: a later feature with Lux? | D4 | | |
| 15 | Should the January Planning report compare nearby assessed property value per square metre of parcel land for matching proposed districts, or omit the indicative value estimate? | R2 | Calgary publishes assessed property value and parcel land area. A comparison could divide the property's assessed value by its parcel land area, group nearby comparables by the proposed district and give the count. When there are too few comparables the report would suppress the estimate. The dataset lacks building floor area for the floor-area method. See MASTER-CHANGES R2. | |
| 16 | May we run four framing images, two through OpenAI GPT Image 2.6 Flare and two through Gemini Nano Banana 2.1, at a USD 1.50 cap? | P1 | Use the same two authored camera views with both providers and score the position of fixed landmarks. Budget approximately USD 0.20–0.45 including input. Free captures matched the drawing buffer with the dock open and used USD 0. [OpenAI pricing](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare) and [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-2.1) | |
| 17 | Which Calgary buildings, public art and local icons should we prepare first for the next catalogue review? | D13 | Supply names or locations and any reference images you want used. January keeps the existing selection while this list is pending. | |

## Catalogue approvals (D1)

The eight reviewed GLBs are available in Git LFS. The original dry-run entries below predate that recovery. The [model handoff](TEST-REPORT.md#claude-model-handoff) lists each rebuilt revision, its verified hash and its current student-trial preflight result.

Each item: trial result, screenshots, model hash. Approval wording goes into the item's promotion package as Andrew's quote.

| Item | Type | Review | Trial | Approval (Andrew) |
|---|---|---|---|---|
| Vancouver Laneway House / Garage Suite | building | [Clay review, model SHA-256](../../tools/catalogue_laneway_house_pilot/evidence/independent-review-v007.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Vancouver Special / Original 1970s | building | [Clay review, model SHA-256](../../tools/catalogue_vancouver_special_pilot/evidence/independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Mile End Cultural Triplex / Cafe Ground Floor | building | [Clay review, model SHA-256](../../tools/catalogue_mile_end_triplex_pilot/evidence/independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| London Crescent Terrace / Bath Stone Grand | building | [Clay review, model SHA-256](../../tools/catalogue_crescent_terrace_pilot/evidence/independent-review-v006.json) | The reviewed GLB matches the hydrated seed by SHA-256. January browser trial pending. | |
| Historical Brick Main Street / Victorian Polychrome | building | [Clay review, model SHA-256](../../tools/catalogue_brick_main_street_pilot/evidence/independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Junction Converted Industrial Loft / Classic Red-Brick | building | [Clay review, model SHA-256](../../tools/catalogue_junction_loft_pilot/evidence/independent-review-v004.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Calgary +15 Connected Tower / Brutalist Concrete Office | building | [Clay review, model SHA-256](../../tools/catalogue_plus15_concrete_pilot/evidence/independent-review-v006.json) | The reviewed GLB matches the hydrated seed by SHA-256. January browser trial pending. | |
| Concert Hall (Modern) / Timber Acoustic | building | [Clay review, model SHA-256](../../tools/catalogue_concert_hall_pilot/evidence/independent-review-v009.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Urban Light Rail Stop / Steel & Glass Shelter | building | [Clay review, model SHA-256](../../tools/catalogue_light_rail_stop_pilot/evidence/independent-review-v002.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Heavy Industrial / Silo Cluster | building | [Clay review, model SHA-256](../../tools/catalogue_silo_cluster_pilot/evidence/independent-review-v006.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
| Waste-to-Energy Plant / Ski Slope WtE | building | [Clay review, model SHA-256](../../tools/catalogue_ski_slope_plant_pilot/evidence/independent-review-v010.json) | Blocked pending the reviewed GLB. The dry run could not read the model file. | |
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
