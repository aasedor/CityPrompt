# January 2027 building picker and render-reference audit

Source checkout `b10db33f485d6cf8bd901001b5da18a6e7fe7694`. The audit evaluated the building picker with production definitions, with and without the optional five-building trial flag. Starter and Explore use the same building choices in both profiles.

## Picker images · D3d

Every one of the 105 default choices and five optional trial choices resolved its primary card image under `/archetypes/buildings/`. The image split is 63 archetype variant images, 33 classroom hero renders and 14 other published or curated images. All 110 image paths were present in the previous Design production preview. The survey and comparison use the existing files. Andrew's house-style choice is pending.

- [Picker inventory](picker-images.csv)
- [Comparison of the three image sources](picker-style-comparison.jpg)
- Archetype variants [1 of 3](picker-archetype-variants-1.jpg), [2 of 3](picker-archetype-variants-2.jpg), [3 of 3](picker-archetype-variants-3.jpg)
- Classroom heroes [1 of 2](picker-classroom-heroes-1.jpg), [2 of 2](picker-classroom-heroes-2.jpg)
- [Other curated and published cards](picker-other-published-cards-1.jpg)

## Render references · D3e

The current runtime nominated an exact reference for 102 of 105 default choices and all five optional trial choices. The 107 references consist of 98 exact variant thumbnails and nine exact variant elevations. The nine elevations resolved at the existing `/families/.../elevation.jpg` locations. None of the choices used a parent or generic fallback. All 107 referenced files decoded as images and matched the previous Design preview files by SHA-256.

Three default choices had no nominated URL. Each has an existing exact image registered for its published model revision under `/archetypes/buildings/`. The hydrated and previous Design preview copies match the SHA-256 asset receipts. Andrew can review exact registration reuse without new image generation, or decide how the January picker should handle an unresolved choice.

| Choice | Existing exact published image |
| --- | --- |
| Terraced Science Centre | `terraced_science_centre/reference-e2aa32dd4cfa.png` |
| Passage Tower | `passage_tower/reference-3073ee61b027.png` |
| Folded-Roof Market Hall | `folded_roof_market_hall/reference-8ec8e9e318cc.png` |

- [Render-reference inventory](render-references.csv)
- [Current picker cards beside the three exact registered images](render-reference-gaps.jpg)

## Verification

[Audit script](audit-picker.mjs) bundles the real picker catalogues, filters, placement data and render candidate selection using the production settings. [Contact sheet script](contact-sheets.py) verifies the resolved images with Pillow. See the [machine-readable summary](summary.json) for counts. The earlier Design check used the static production files. The final integrated production preview at `http://localhost:5178` served all 110 card URLs and 107 nominated reference URLs with HTTP 200, image content types and hashes matching the hydrated public files. The HTTP receipt is `artifacts/jan2027-test/phase3-picker-http.json`. Lux preview delivery and live provider selection still need their own checks.

From the repository root, run `node docs/picker-audit/audit-picker.mjs`, then `python docs/picker-audit/contact-sheets.py` with Pillow installed. To check a different local production build, set `CITYPROMPT_PICKER_PREVIEW_DIR` to its public root before the audit.
