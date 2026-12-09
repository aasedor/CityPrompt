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
| 5 | Keep the five-building, claude-details-live and street-view-live branches, or name the branches you approve for later deletion? [default: keep] | MERGE-ORDER | The Street View branch's `ed1efef92` has no patch-equivalent in the fetched `deployment-version` history. The later opt-in implementation is present in `7e89e6814` and `75966a015`. Eight of the original touched paths still differ from the newer branch. Review those differences before deleting the Street View branch. | |
| 6 | Land Use Map Studio drawing controls: confirm or change the proposed list | S8 | Parcel rezoning, globe corner editing, reachable drawing controls and 1.5 m snapping are available for review. Should splitting an area be added to the January scope? | |
| 7 | Site assessment placed at the end of City Data? [default: yes] | S6 | | |
| 8 | Building category labels in bylaw language (table in D2) | D2 | Built by Claude on the release branch as drafted, with one split: Mixed Use is its own category. 9 Dec: Andrew renamed Industrial & Utilities to **Industrial, Utilities & Transit** (CTrain and transit stations are there); works depot and brewery stay where they are. Terms checked in the online bylaw: Single Detached Dwelling, Semi-detached Dwelling, Duplex Dwelling, Rowhouse Building, Townhouse, Multi-Residential Development (in `districtRules.json`); Backyard Suite (s.153.1); Parking Lot – Structure (s.253, so the label stays plain "Parking Structures" and the note names the bylaw use). Ids unchanged. Change any label in `pickerCategories.ts` / `guide.ts` | |
| 9 | Which picker style should January use: exact variant front views, classroom hero renders, or the current approved mix? [default: exact-variant front reference] | D3d | [Contact sheet](../picker-audit/picker-style-comparison.jpg). All 105 default cards and five optional choices resolved a real image. The source mix is 63 variant images, 33 classroom heroes and 14 other published cards. | |
| 10 | Approve routing the renderer to the three existing exact published images, or keep those variants out of the January picker until the references are resolved? | D3e | [Reference gaps](../picker-audit/render-reference-gaps.jpg). Terraced Science Centre, Passage Tower and Folded-Roof Market Hall each have existing exact registered artwork with verified bytes. Reusing those files requires no new image generation. Nine other exact elevations currently resolve through legacy paths. | |
| 11 | Extra at-grade streets from the Lux branch: show to students? [default: no] | D3b | | |
| 12 | People/animals: keep placed figures as instructions, or hide for January (fallback) | D6 | | |
| 13 | Approve six Gemini park/street comparison images with a USD 1.00 cap? After reviewing the pairs, ship the setting or keep building references only? | P2 | [Reference experiment](../RENDER_REFERENCE_WIRING_2026-12.md). Estimated USD 0.45–0.65. Original 3D sources checked for aerial and oblique views; no paid calls made. | |
| 14 | Point clouds (PLY/LAS) as site context: a later feature with Lux? | D4 | | |
| 15 | Planning report property value: (a) land-value method by proposed district, or (b) leave out for January | R2 | Assessment data has land area but no floor area (MASTER-CHANGES R2) | |
| 16 | May the P1 framing check run four paid images, two through OpenAI and two through Gemini? What spending cap do you approve? | P1 | Free Chromium capture checks are in progress. Provider calls require your approval of the count and budget. | |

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
