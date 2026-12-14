# Building width and depth review

11 December 2026 · Local editor · Second pass

Of the 107 building entries in the standard catalogue, 53 have both width and depth controls. Five were already adjustable on both axes. The 48 additions include three buildings that previously had depth controls only. The industrial shed retains its depth control.

## How changes work

- Each fit requires the asset ID, variant and model revision in the matching frontend and backend `catalogueFits.json` files. A changed revision must be reviewed again.
- The five settings on each axis are 75%, 87.5%, 100%, 112.5% and 125% of the **design** dimension. The site rectangle includes the model's projections and clearance. Its size is rounded outward to the nearest decimetre.
- New `xBands` and `zBands` pairs give flexible intervals in metres in the retained model's coordinate system. The spaces between pairs and the outer returns keep their widths. For example, the Porchlight row has four protected door positions. The surrounding runs absorb the change. Long uninterrupted slopes need a continuous run to keep roof details on the plane.
- These fits can change the width of glazing and the spacing of architectural elements. They generally keep the existing number of openings. The earlier repeating-bay recipes remain in use where specified.
- The original geometry stays in the loader cache. The editor and GLB export use the same fitted clone. Reset removes the fit from the saved placement.
- An explicit `fixedHomes` flag preserves the modelled dwelling count for nine multi-home designs with a fixed layout. Adjusted gross floor areas and variable suite yields remain estimates. Storey limits are independent of width and depth.

## Checks

The visual pass used the retained GLBs from both sides at the native storey count. Each sheet shows the original, 75% on both axes, 125% on both axes, wide and shallow, and narrow and deep. Each view is framed independently. These are exterior checks for conceptual planning. They do not establish interior clearances, building code compliance or usable suite layouts.

The geometry sweep covered 1,750 combinations across all 25 pairs of width and depth and the applicable minimum, original and maximum storey counts. The resulting extents matched backend model dimensions within 2 mm, stayed in their plots and left source buffers unchanged. The three-storey Arched Mill loses a 60 mm stone projection on each face. Its saved plot retains clearance.

The popup tests exercised both controls, reopening saved properties and resetting all 53 models. The independent report check used 212 single-building Calgary snapshots at the four extreme pairs. For example, the Porchlight row stayed at four homes with an estimated 223 m² at the smallest setting and 619 m² at the largest.

## Candidates held back

| Building | Reason to keep the previous controls |
| --- | --- |
| Grand Deco Cinema | Narrowing crowds the arches beside the marquee. |
| Corner Café & Apartments | The two angled wings need separate controls for the dormers and awning. |
| Classic retail strip | Sign lettering and shopfront spacing need separate treatment. |
| Folded-Roof Materials Recovery Hall | The vehicle doors compete with the spacing of the three roof folds. |
| Industrial shed | Contraction opens a seam in the pitched roof. Depth remains available. |
| Provincial Brick school | Dormers and the clock tower need their own roof controls. |
| Garden Court Senior Residence | Separate wing and courtyard spacing is needed to protect the garden. |
| Gastown Heritage Commercial | The historic lettering and arched shopfronts lose proportion. |
| Mews Coach House | The tree and the surrounding street slab move with the house. |
| Old Montreal Limestone Commercial | Opposing changes in width and depth turn the dome into an oval. |
| Toronto Bay And Gable | Brickwork protrudes through the intersecting roofs. |

The review images, model hashes and measurements remain outside the source tree. No source GLBs were replaced.
