# Selection planning data

## Catalogue identities

The building picker, selected object and report share quantities in
`src/data/catalogueBuildingQuantities.json`. Use the exact variant and revision
and keep the original evidence with each count. A different floor programme,
footprint scale or unknown revision cannot inherit these values. Use
`node scripts/check-model-contract.mjs --write` from the frontend to regenerate
the two backend mirrors, then check them without the flag. Saved teaching models
can carry quantities without becoming available to the production picker.

The Brick Podium Condo Tower and Slab Balcony Tower retain the previous
88 and 48 home scenarios as point estimates. The referenced design descriptions
do not document a suite schedule. The Garden Court Senior Residence has a floor
area estimate but no verified count of self-contained dwellings. Keep that
field absent until a programme is supplied. Unknown quantities and measured
zeros have different meanings. A placement rectangle is insufficient evidence
for a reference lot area.

Building programmes are indexed by variant and pinned to a revision. A physical
`form` identifies a design such as a station where the complete set of legal
uses is unresolved. Use `review` to hold the classification or `siteReview`
when a known programme still requires site or operator evidence. All components
must match. Alternatives within one component describe different legal names
or arrangements that can apply to the same programme.

Parks match by placement ID, variant and revision, including the saved layout
identity for native parks. Use `amenities` for permanent features of that
layout and `plannedAmenities` for the intent of a valid flexible outline.
Drawn layouts derive their fitted facilities and walking links separately.

Street labels describe the selected cross-section. Only a municipal section
gets the road classification heading. A concept, diagram, walking route or
fixed scene does not establish measured traffic. Site-specific traffic inputs
belong to the saved section and approach. Signal examples apply the
[effective green fraction to saturation flow](https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm).
A daily count is never converted to hourly capacity.

## Calgary screening sources

The [City of Calgary Land Use Bylaw](https://www.calgary.ca/planning/land-use.html)
provides the consolidated 1P2007 text effective August 5, 2026 and later
amendment information. The local district snapshot dates to October 5, 2026.
Each district in `districtRules.json` links to the City division used for its
sections. The supplemental table uses these same 68 district sources.
For a refresh, review both permitted and discretionary lists, any references
to earlier subsections and conditions on existing versus proposed buildings.
Check plain text items as well as linked use names. Do not rely on the older
listed-use matrix alone.

The additional use definitions are Child Care Service (165), Food Production
(198.1), General Industrial – Light (203.2), Health Care Service (204),
Hospital (208.1), Liquor Store (225), Manufactured Home (227), Municipal Works
Depot (241), Protective and Emergency Service (270), Storage Yard (313) and
Utility Building (322). Preserve the existing-building restrictions for child
care and the site limits in 1094(2)–(3). Sections 134(1)(b) and 270.1 address
municipal transit separately. Its district height exemption cannot be applied
to separate commercial tenants.

This is an educational use and height screen. A district example is not a
parcel designation or an approval. Confirm mapped modifiers, applicable
amendments, operator, access, setbacks, density and other parcel standards
before relying on a result. A Direct Control or custom designation requires
separate review.
