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

D3c. Confirm the approach street classification for both road bridges and the governing revision and clause of Calgary Transit’s LRT Design Guidelines Manual for the rail bridge approaches. The V footbridge has ground-level doors facing inward, so review a separate path connection design before exposing automatic snapping for that bridge. A step-free alternative for stair bridges needs a reviewed connection to the elevated deck. The January classroom roster should use the D3c fallback for bridges that still lack a verified ground-level connection. [Bridge rules and evidence](research/D3C-BRIDGE-RAMP-RULES.md)
