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
| 12 | People/animals: keep placed figures as instructions, or hide for January (fallback) | D6 | | |
| 13 | May we run six park and street comparison images using Gemini Nano Banana 2.1 at a USD 1.00 cap? After reviewing the pairs, should January add those references or keep building references only? | P2 | Original 3D sources were checked for aerial and oblique views. The six calls are estimated at USD 0.26–0.45. [Reference experiment](../RENDER_REFERENCE_WIRING_2026-12.md) | |
| 14 | Point clouds (PLY/LAS) as site context: a later feature with Lux? | D4 | | |
| 15 | Should the January Planning report compare nearby assessed land value per square metre by proposed district, or omit the indicative value estimate? | R2 | Calgary assessment fields include land area and assessed value. They lack building floor area for the proposed floor-area method. The land method would use saved study zones, state its comparable count and suppress an estimate when there are too few comparables. See MASTER-CHANGES R2. | |
| 16 | May we run four framing images, two through OpenAI GPT Image 2.6 Flare and two through Gemini Nano Banana 2.1, at a USD 1.50 cap? | P1 | Use the same two authored camera views with both providers and score the position of fixed landmarks. Budget approximately USD 0.20–0.45 including input. Free captures matched the drawing buffer with the dock open and used USD 0. [OpenAI pricing](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare) and [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-2.1) | |

## Catalogue approvals (D1)

Each item: trial result, screenshots, model hash. Approval wording goes into the item's promotion package as Andrew's quote.

| Item | Type | Review | Trial | Approval (Andrew) |
|---|---|---|---|---|
| Vancouver Laneway House / Garage Suite | building | pass | | |
| Vancouver Special / Original 1970s | building | pass | | |
| Mile End Cultural Triplex / Cafe Ground Floor | building | pass | | |
| London Crescent Terrace / Bath Stone Grand | building | pass | | |
| Historical Brick Main Street / Victorian Polychrome | building | pass | | |
| Junction Converted Industrial Loft / Classic Red-Brick | building | pass | | |
| Calgary +15 Connected Tower / Brutalist Concrete Office | building | pass | | |
| Concert Hall (Modern) / Timber Acoustic | building | pass | | |
| Urban Light Rail Stop / Steel & Glass Shelter | building | pass | | |
| Heavy Industrial / Silo Cluster | building | pass | | |
| Waste-to-Energy Plant / Ski Slope WtE | building | pass | | |
| Stephen Avenue pedestrian mall | street (candidate) | runtime review on file | | |
| Median LRT avenue | street (candidate) | runtime review on file | | |
| LRT right-of-way | street (candidate) | runtime review on file | | |
| High-speed rail line | street (candidate) | runtime review on file | | |
| 13 native parks (stormwater pond + batches 1–4) | parks (pilot, as live parks) | runtime reviews on file | | |
| Street cross-section builder | feature | — | | |
| Intersection fixes | feature | — | | |

## Paid usage log

| Date | Item | Provider | Count | Approved by Andrew |
|---|---|---|---|---|

## Bridge approach source

D3c. Which revision and clause of Calgary Transit’s LRT Design Guidelines Manual should the classroom tool use for rail bridge approach grades? The public City bridge guide refers to that manual. The pedestrian and cycling rules are documented in `research/D3C-BRIDGE-RAMP-RULES.md`.
