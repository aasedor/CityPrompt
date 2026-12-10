# D3c research: sources for bridge approach (ramp) rules

Prepared by Claude, 2026-12-08, for `bridgeApproachRules.ts` (CODEX-DESIGN.md §D3c). Values are listed only with a source.
**Codex: open each source and confirm the clause before using a value. Record the confirmed clause in the code comment.**

## Confirmed 2026-12-09

| Application | Verified values | Source |
|---|---|---|
| Walking and cycling bridge approaches | Ramp runs up to 9 m at a maximum grade of 1:12. Intermediate landings are 1.5 m long with a 1% longitudinal grade. | [City of Calgary bridge design guidelines, 2024, §4.3, printed p. 13](https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-bridges-transportation-structures-2024.pdf#page=23) |
| Active transportation bridge spans | The longitudinal span grade is 1% to 5%. Approach runs use the separate rule above. | [City of Calgary bridge design guidelines, 2024, §4.3, printed p. 13](https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-bridges-transportation-structures-2024.pdf#page=23) |
| Collector street grades | The maximum collector grade is 8%. At a collector intersection the approaching street is limited to 4% and the applicable tie-in geometry depends on the alignment. The two road bridge profiles do not identify the approach street class. | [City of Calgary subdivision servicing guidelines, printed p. 63](https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-for-subdivision-servicing-2014.pdf#page=65) |
| LRT bridge approaches | The City bridge guide refers to Calgary Transit's LRT Design Guidelines Manual. A governing longitudinal approach grade was unavailable in the public documents checked. | [City of Calgary bridge design guidelines, 2024, §1.1, printed p. 1](https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-bridges-transportation-structures-2024.pdf) |

The earlier generic ramp references below are background. Use the Calgary bridge-specific rule for the pedestrian and cycling work. For a 3.32 m drop at the maximum grade, five runs with four intermediate landings require 45.12 m of horizontal approach. For 7 m the same calculation requires ten runs with nine landings and 95.88 m overall. Check the two banks independently.

The current route saves a two-endpoint source span. The renderer adds the verified modules inside that span, the connection check uses the saved corridor and the walkthrough uses the source walking paths. Adding ramps only as display meshes would leave the drawing, ground-level snapping and walking geometry out of sync. Extend the footprint and connection contract before enabling the approaches. Any authored endpoint elevation and any absolute reference elevation used by the viewer must be tracked so exports can carry authored geometry without using tile-derived heights.

## Walking ramps (pedestrian bridges)

| Rule | Value | Source | Status |
|---|---|---|---|
| Standard Calgary applies to accessible design | City of Calgary *Access Design Standards* (2016) build on CSA B651-12, *Accessible Design for the Built Environment* | calgary.ca/PDA/pd/Documents/development/access_design_standards.pdf | Source found; **ramp clause not yet read**. The City says an update is in internal review, expected in 2026. Check for a newer edition. |
| Curb ramp running slope | 1:20 max | Accessibility Standards Canada, CAN-ASC-2.3 §5.1.3.2 (accessible.canada.ca/node/454) | Found (federal standard). Applies to curb ramps only, not bridge approaches. |
| Ramp running slope on a barrier-free path | 1:12 max; 1:20 preferred where space allows | Commonly cited from CSA B651 (e.g. Winnipeg ramp brochure, Yorkton barrier-free ramps) | **Secondary sources only.** Confirm in CSA B651 or Calgary ADS, and take landing length and maximum rise per run from the same clause. |

Suggested default once confirmed: walking ramps at 1:20 (5%) so no handrail/landing system is needed, with "steeper ramp with
landings (1:12)" as an option that adds landings at the confirmed interval.

## Cycling ramps (cycle bridges and flyovers)

| Rule | Value | Source | Status |
|---|---|---|---|
| Bridge and ramp grade for all-ages cycling | Start at 3%; up to 5% acceptable if 3% isn't feasible | City of Vancouver, *Design Guidelines for All Ages and Abilities Cycling Routes* | Found. A Canadian municipal guideline, not Calgary's. Prefer TAC GDG Chapter 5 (2017) or Calgary's draft Street Manual if they give a value. |
| Shared-use path grade | Over 5% only at overpasses/underpasses, as ramps with landings | TxDOT Roadway Design Manual 19.3.3.2 | Found (US). Use for reasoning only, not as the Calgary value. |

Suggested default: 5% maximum for cycle approaches, labelled with the Vancouver source until a TAC or Calgary value is confirmed.

## Road and rail approaches

| Rule | Value | Source | Status |
|---|---|---|---|
| Maximum road grade by street class | Not found yet | Calgary *Design Guidelines for Subdivision Servicing* (2014/2020) alignment standards by classification; the draft *Street Manual* (based on TAC GDG) has a vertical alignment chapter | **CHECK.** Read the alignment standards table for Skeletal/Arterial/Collector/Local and use those values. |
| Rail (LRT/heavy rail) grade | Not found yet | Calgary Transit LRT design guidelines or the operator's standard | **CHECK**, or leave rail bridges without approaches and use the D3c fallback (hide) for January. |

## Note on the numbers

Approach length = deck height ÷ grade, plus landings. At 5%, the 3.32 m tied-arch footbridge needs about 66 m per end; the 7 m
V-footbridge needs about 140 m per end. Students need to see that cost of height in the drawing preview (D3c step 4). It's a useful
teaching point, and also a reason to offer stairs alongside ramps on walking bridges.

## January implementation and evidence

The approved source profiles contain access geometry that a zero `approachM` does not describe. The tied arch has skewed stairs with a first tread at about 0.194 m. The S-flyover has a native cycle ramp at each end that starts at 0.06 m, slightly below the prepared path finish. The V footbridge reaches grade through four stair flights inside each tower, with the ground doors facing inward. [Production source review](../../reviews/drawn-bridge-production-nine-2026-10-31.md)

The tied arch now gets a ramp to its first tread and a landing at each end. On the prepared site, the tread sits about 0.114 m above the 0.08 m pathway finish, so each ramp run is about 1.37 m. The S-flyover gets a paved link from its first exposed native ramp section to a ground-level landing. The site plan reserves about 2.84 m beyond each structural end for the tied arch and 1.5 m for the flyover. The draw preview reports the full length of each new connection.

Both bridges retain their approved source modules. The saved footprint includes the approach reservation and retains two controls for the structural span. Paths of compatible width snap to both feet. The server checks the footprint against the approved profiles and accepts an intersecting path only at its landing. The camera and 3D capture use the same approach profile. The approach geometry uses the prepared plane and authored plan coordinates. [Implementation](../../../frontend/src/components/viewer/globe/bridgeGroundApproaches.ts)

168 focused frontend tests passed. They cover the two Calgary ramp examples, path snapping to both ends, footprint and control recovery after reload, endpoint edits, and agreement between the mesh and walking heights. 124 backend clearance and compiler tests passed, including project-neighbour validation in both save directions, oblique placement, and rejection of a missing approach reservation. A native browser run through draw, save, reopen, walkthrough, and capture remains open. Both styles still require the prepared level site specified by their approvals. Unequal banks, step-free alternatives to existing stairs, V tower connections, and vehicle and rail approaches require further work.

## Road bridge approaches

The December 9 screenshot shows the seven-panel Pratt steel truss. The saved 800 Macleod zone used the drawn route identity and omitted the approach flag. Its structural span measured 41.2704 m. The parcel extended approximately 23 m past the nearer structural end. A collector approach descending from the full source deck needs 72.75 m at each end. The original project was read for diagnosis. The native review uses a separate copy.

| Released source | Measured section | New access on a level parcel |
|---|---|---|
| Steel Truss Road Bridge, source `d01804b3` | 5 m carriageway, 5.15 m footways. The clear footways occupy 6.8–9.3 m to either side of the centreline. | A 12.4 m carriageway, two sidewalks and matching source markings extend from each abutment. |
| Stone Arch Road Bridge, source `5300077e` | 11 m carriageway, 11.15 m footways. Paving occupies 6–8.4 m from the centreline. The sidewalk stops 5 m and 3.79 m inside the two quay ends. | A 12 m four-lane carriageway and two sidewalks reach both banks. Paving crosses the existing quay aprons to meet the raised footways. A full-height collector approach uses 159.5625 m per end. |

The carriageway uses a continuous grade. Independent sidewalk runs and intermediate landings share the same end reservation. The selected collector or 60 km/h arterial class caps the longitudinal road grade at 8% or 6%, respectively. These are straight street connections. An intersecting street has separate alignment rules. The active-transportation grades and landings come from the City bridge guideline. [Calgary collector vertical alignment, printed p. 63](https://www-prd.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-for-subdivision-servicing-2014.pdf#page=65) · [Arterial vertical alignment, printed p. 29](https://www-prd.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-for-subdivision-servicing-2014.pdf#page=31) · [Bridge design guidelines, §4.3](https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-bridges-transportation-structures-2024.pdf#page=23)

New drawings fit the highest rigid deck seat that leaves both ramps inside the prepared parcel. Existing drawings offer **Add bridge approaches** in the street settings, with the proposed height and both lengths visible before save. Lowering the whole assembly reduces under-deck clearance. On unequal banks, the landing must meet a proposed green-space terrace at its saved elevation. A connecting road or path can follow the raised terrace where the full footprint is supported. Project export uses the authored seat and terrace offsets. The local globe keeps its absolute display datum.

The focused checks include the original compact parcel shape and locked near-maximum steel span, relocated in the test fixture. They exercise ordinary drawing and retrofit controls, the two traffic classes, path and street snapping, rejection of a missing bank, raised and level landings, road and footway heights on both sides, GLB geometry, and the exported plan centreline. Public intersection design, traffic simulation, natural terrain, independent accessibility certification and changes to the approved source bridges are outside this review. The tied-arch stairs and the rail source cuts retain the limits documented above.
The native saved-project review identified a collision between the extended street polygon and its supporting east terrace. The placement check accepts that terrace across the flat terminal landing only when both outside edges of the road and footways meet the bank. An unrelated park or a bank advancing into the sloped run still blocks placement.
