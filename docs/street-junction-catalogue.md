# Adding streets to the junction catalogue

An ordinary linear street in streetPathArchetypes.json enters the at-grade junction trials automatically. Give each variant a stable ID and its parent a nominal width in metres. Set the catalogue shape and category to describe what students actually place. A bridge, an intersection treatment or a fixed model needs its own connection behaviour. Review catalogueTreatment when adding a new specialist category.

The placement tool and scene renderer need the selected variant and its authored centreline. Preserve both when saving a street. Custom cross sections use the existing custom-section reader. Crossings use the local direction of each approach and require enough length for the actual street widths. Parallel and collinear roads do not define an X crossing.

### Skewed intersections

Use the saved centreline bearings at the join. An asymmetric native section uses model X to the right of travel and the ribbon profile measures positive offset to the left. Compare the clipped node bands with the visible source carriageway and cycle track in both travel directions.

Fit each marked crossing on its own leg, with its ramp aligned to the crossing. Follow the connecting walking band where the paint and landings fit within it. At sharper motor-street skew, favour the shorter roadway crossing. Keep fixtures clear through the landings, including where a landing extends onto a retained approach. Carry a protected cycle track through the join and mark its actual vehicle conflict. At a T-junction the closed side retains its through sidewalk and cycle track. [Caltrans, skewed intersection treatments](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/ped-bike/f0018151-intersection-guide-bicycles-pedestrians-a11y.pdf#page=54) · [Calgary, curb ramp alignment](https://www.calgary.ca/content/dam/www/ca/city-clerks/documents/council-policy-library/tp021-complete-streets-policy.pdf#page=39) · [NACTO, unsignalized bikeway crossings](https://nacto.org/publication/urban-bikeway-design-guide/designing-safe-intersections/unsignalized-intersections/design-tools/)

For a visual check, draw a skewed T in both orders, a right-angle four-way and a T on a curve. Inspect the original bands, the approach ramps, the markings, and the closed side from above and at eye level. Move the free endpoint and verify that Undo and reopen recover the exact saved route.

After changing the catalogue, run these commands from frontend and include the updated backend/app/data/junction_street_sections.json in the change.

```sh
UPDATE_JUNCTION_CATALOGUE=1 npx vitest run src/trials/junctions/fourWayMatrix.test.mjs -t 'keeps backend admission'
npx vitest run src/trials/junctions/catalogueCoverage.test.ts src/trials/junctions/fourWayMatrix.test.mjs
```

The variant test builds T and four-way intersections against a collector. The pairing test checks representative streets against one another and validates mesh coordinates. Before releasing a new profile, inspect its corner returns and crossings in four-way-trials.html, especially where an arterial, cycle track or median meets a narrow street.

## Test in a local City Prompt project

Use the proposed-Lux-local-trial branch with the frontend and backend from the same checkout. Keep your usual local environment, database and hydrated catalogue assets. From frontend, run npm ci if its lockfile changed, then npm run dev. Restart the local backend to load the trial's street checks. Follow the address Vite prints (normally http://localhost:5174).

Open a test project and choose Streets in the placement tools. Browse the regular street categories or search by name or variant ID. Click the street card (**Choose & draw route**) to start drawing directly on the map. Draw route points and press Enter. Save, reload, and inspect both streets. A protected cycle avenue meeting a Calgary divided arterial makes a useful first pairing.

For the optional standalone study, open /four-way-trials.html on the same development server. Use the project map for specialist routes such as elevated rail and bridges. Use **Custom cross-section** to design a new section. Fixed review models and diagrams retain their catalogue placement rules. The study and the project have separate saves.

The added picker runs on the development server. No merge to a release branch or deployment is needed.
