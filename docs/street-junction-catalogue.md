# Adding streets to the junction catalogue

An ordinary linear street in streetPathArchetypes.json enters the at-grade junction trials automatically. Give each variant a stable ID and its parent a nominal width in metres. Set the catalogue shape and category to describe what students actually place. A bridge, an intersection treatment or a fixed model needs its own connection behaviour. Review catalogueTreatment when adding a new specialist category.

The placement tool and scene renderer need the selected variant and its authored centreline. Preserve both when saving a street. Custom cross sections use the existing custom-section reader. Crossings use the local direction of each approach and require enough length for the actual street widths. Parallel and collinear roads do not define an X crossing.

After changing the catalogue, run these commands from frontend and include the updated backend/app/data/junction_street_sections.json in the change.

```sh
UPDATE_JUNCTION_CATALOGUE=1 npx vitest run src/trials/junctions/fourWayMatrix.test.mjs -t 'keeps backend admission'
npx vitest run src/trials/junctions/catalogueCoverage.test.ts src/trials/junctions/fourWayMatrix.test.mjs
```

The variant test builds T and four-way intersections against a collector. The pairing test checks representative streets against one another and validates mesh coordinates. Before releasing a new profile, inspect its corner returns and crossings in four-way-trials.html, especially where an arterial, cycle track or median meets a narrow street.
